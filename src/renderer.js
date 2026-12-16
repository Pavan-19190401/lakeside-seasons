// Procedural Dot-Matrix Lakeside Renderer (Summer -> Autumn -> Winter)
// 100% original Canvas2D + typed pixel buffer implementation.

export const LOOP_DURATION = 18.0;
const W = 160;
const H = 128;

// Deterministic hash helpers
function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mixRGB(c1, c2, t) {
  return [
    c1[0] + (c2[0] - c1[0]) * t,
    c1[1] + (c2[1] - c1[1]) * t,
    c1[2] + (c2[2] - c1[2]) * t,
  ];
}

function blendWeights(w, summer, autumn, winter) {
  return [
    summer[0] * w.s + autumn[0] * w.a + winter[0] * w.w,
    summer[1] * w.s + autumn[1] * w.a + winter[1] * w.w,
    summer[2] * w.s + autumn[2] * w.a + winter[2] * w.w,
  ];
}

// Quadratic Bezier point
function qbez(p0, p1, p2, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

export class LakesideRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });

    // Low-res logical pixel buffer
    this.lowCanvas = document.createElement('canvas');
    this.lowCanvas.width = W;
    this.lowCanvas.height = H;
    this.lowCtx = this.lowCanvas.getContext('2d');
    this.imgData = this.lowCtx.createImageData(W, H);
    this.buf = this.imgData.data;

    // Downsampled bloom buffer (works across all browsers including iOS Safari)
    this.bloomCanvas = document.createElement('canvas');
    this.bloomCanvas.width = 40;
    this.bloomCanvas.height = 32;
    this.bloomCtx = this.bloomCanvas.getContext('2d');

    // Dot-matrix mask pattern cache
    this.dotPitch = 0;
    this.maskPattern = null;

    this._buildGeometry();
    this._buildParticles();
  }

  _buildGeometry() {
    // Distant shoreline silhouette height
    this.treeLine = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const n =
        Math.sin(x * 0.065) * 2.4 +
        Math.sin(x * 0.19 + 1.3) * 1.5 +
        Math.sin(x * 0.43 + 2.7) * 0.9 +
        hash1(x * 1.7) * 1.1;
      this.treeLine[x] = 43.5 - Math.max(0, n + 1.8);
    }

    // Foreground meadow shore contour (slopes gently higher on right under willow)
    this.shoreY = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const slope = 91.5 - u * 10.5 - Math.pow(u, 2.2) * 3.5;
      const wave = Math.sin(x * 0.09 + 0.5) * 1.1 + Math.sin(x * 0.24) * 0.45;
      this.shoreY[x] = slope + wave;
    }

    // Trunk & primary wood mask
    this.woodPixels = [];
    const woodMap = new Map();
    const putWood = (x, y, shade) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
      const key = iy * W + ix;
      const prev = woodMap.get(key);
      if (!prev || shade > prev.shade) {
        woodMap.set(key, { x: ix, y: iy, shade });
      }
    };

    // Main curved willow trunk on right side
    for (let y = 16; y <= 112; y++) {
      const v = (y - 16) / 96;
      const cx = 148.5 - Math.sin(v * Math.PI * 0.85) * 4.5 + (v > 0.78 ? (v - 0.78) * 14 : 0);
      const halfW = 3.2 + Math.pow(v, 1.35) * 6.8 + (v > 0.8 ? Math.pow((v - 0.8) * 5, 2) * 0.8 : 0);
      for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x++) {
        const dx = (x - cx) / halfW;
        if (Math.abs(dx) <= 1.0) {
          const bark = hash2(x * 1.3, y * 0.45);
          const rim = clamp(0.65 - dx * 0.55, 0.12, 1.0);
          const ridge = Math.sin(x * 1.4 + y * 0.25 + bark * 2.2) * 0.18;
          putWood(x, y, clamp(rim + ridge, 0.1, 1.0));
        }
      }
    }

    // Arching main upper limb (passes over swing pivots x=77..91 around y=19)
    const drawLimb = (p0, p1, p2, r0, r1, steps = 160) => {
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const [bx, by] = qbez(p0, p1, p2, s);
        const r = lerp(r0, r1, s);
        const ir = Math.ceil(r);
        for (let oy = -ir; oy <= ir; oy++) {
          for (let ox = -ir; ox <= ir; ox++) {
            if (ox * ox + oy * oy <= r * r + 0.15) {
              const rim = oy < 0 ? 0.82 : 0.42;
              const bark = hash2(Math.round(bx + ox), Math.round(by + oy)) * 0.22;
              putWood(bx + ox, by + oy, clamp(rim + bark - 0.1, 0.15, 0.98));
            }
          }
        }
      }
    };

    // Upper sweeping branch (anchors the rope swing!)
    drawLimb([145, 24], [102, 11], [24, 21], 3.1, 0.7);
    // Secondary lower arching branch
    drawLimb([143, 38], [108, 27], [46, 33], 2.5, 0.65);
    // Top-right crown branch
    drawLimb([147, 22], [154, 12], [159, 6], 2.3, 0.8);
    // Short mid-left twig fork
    drawLimb([94, 17], [74, 11], [54, 13], 1.4, 0.5);

    this.woodPixels = Array.from(woodMap.values());

    // Hanging willow vine anchors along the arching limbs
    this.vines = [];
    const vineSpecs = [
      { bx: 28, by: 21, len: 24, thick: 1 },
      { bx: 34, by: 20, len: 31, thick: 1 },
      { bx: 41, by: 19, len: 27, thick: 1 },
      { bx: 48, by: 18, len: 35, thick: 1 },
      { bx: 55, by: 17, len: 29, thick: 1 },
      { bx: 61, by: 17, len: 38, thick: 1 },
      { bx: 67, by: 17, len: 25, thick: 1 },
      { bx: 72, by: 17, len: 19, thick: 1 }, // shorter above swing left
      { bx: 96, by: 18, len: 26, thick: 1 }, // clears swing right
      { bx: 102, by: 19, len: 39, thick: 1 },
      { bx: 109, by: 20, len: 43, thick: 1 },
      { bx: 115, by: 21, len: 36, thick: 1 },
      { bx: 121, by: 22, len: 47, thick: 1 },
      { bx: 127, by: 24, len: 42, thick: 1 },
      { bx: 133, by: 25, len: 50, thick: 1 },
      { bx: 138, by: 27, len: 44, thick: 1 },
      // Lower secondary branch vines
      { bx: 50, by: 33, len: 21, thick: 1 },
      { bx: 58, by: 31, len: 26, thick: 1 },
      { bx: 65, by: 30, len: 18, thick: 1 },
      { bx: 99, by: 29, len: 29, thick: 1 },
      { bx: 107, by: 30, len: 34, thick: 1 },
      { bx: 116, by: 31, len: 38, thick: 1 },
      { bx: 125, by: 33, len: 33, thick: 1 },
      { bx: 134, by: 35, len: 39, thick: 1 },
    ];

    vineSpecs.forEach((v, idx) => {
      const leafNodes = [];
      for (let dy = 2; dy <= v.len; dy += 2) {
        const s = dy / v.len;
        leafNodes.push({
          dy,
          rx: (hash1(idx * 31 + dy) > 0.45 ? 2 : 1),
          ry: 1.5,
          ox: (hash1(idx * 17 + dy * 3) - 0.5) * 2.2,
          tone: clamp(1 - s * 0.45 + (hash1(idx * 9 + dy) - 0.5) * 0.35, 0.1, 1.0),
          shedAt: hash1(idx * 53 + dy * 7),
        });
      }
      this.vines.push({ ...v, phase: idx * 0.57, leafNodes });
    });

    // Canopy foliage puffs crowning the upper branches
    this.canopyClusters = [];
    const canopyCenters = [
      [34, 17, 7, 4], [46, 15, 9, 5], [58, 13, 10, 5], [71, 13, 9, 5],
      [84, 12, 11, 5], [98, 12, 12, 6], [112, 13, 13, 6], [126, 15, 13, 7],
      [140, 14, 14, 8], [152, 11, 11, 8], [154, 22, 9, 7],
      [62, 26, 7, 4], [108, 25, 9, 5], [124, 27, 10, 5], [136, 28, 9, 5],
    ];
    canopyCenters.forEach(([cx, cy, rx, ry], ci) => {
      for (let i = 0; i < 24; i++) {
        const a = hash1(ci * 97 + i * 11) * Math.PI * 2;
        const r = Math.sqrt(hash1(ci * 71 + i * 19));
        const px = cx + Math.cos(a) * rx * r;
        const py = cy + Math.sin(a) * ry * r;
        this.canopyClusters.push({
          x: px,
          y: py,
          rad: 1.2 + hash1(ci * 43 + i * 5) * 1.4,
          tone: clamp(0.75 - (py - 8) / 28 + (hash1(ci * 13 + i) - 0.5) * 0.35, 0.1, 1.0),
          shedAt: hash1(ci * 83 + i * 29),
          phase: hash1(ci * 23 + i) * 6.28,
        });
      }
    });

    // Lake sparkle anchors concentrated along sunlit water path
    this.sparkles = [];
    for (let i = 0; i < 240; i++) {
      const sx = 10 + hash1(i * 19.3) * 112;
      const minY = 50;
      const maxY = this.shoreY[Math.floor(sx)] - 2;
      const sy = minY + Math.pow(hash1(i * 41.7), 0.85) * (maxY - minY);
      // Sun path bias: brighter & denser along diagonal sun reflection
      const sunCenter = 28 + (sy - 48) * 0.92;
      const dist = Math.abs(sx - sunCenter);
      if (dist < 42 || hash1(i * 7.1) > 0.45) {
        this.sparkles.push({
          x: Math.round(sx),
          y: Math.round(sy),
          freq: 2.0 + hash1(i * 11.1) * 3.8,
          phase: hash1(i * 29.9) * Math.PI * 2,
          strength: clamp(1.05 - dist / 48, 0.34, 1.0),
        });
      }
    }

    // Meadow autumn leaf litter anchors
    this.litter = [];
    for (let i = 0; i < 170; i++) {
      const lx = Math.floor(hash1(i * 37.3) * W);
      const sy = this.shoreY[lx];
      const ly = Math.floor(sy + hash1(i * 61.9) * (H - 1 - sy));
      this.litter.push({
        x: lx,
        y: ly,
        appearAt: hash1(i * 13.7),
        hue: hash1(i * 23.1),
      });
    }
  }

  _buildParticles() {
    // Falling leaves pool
    this.leaves = [];
    for (let i = 0; i < 68; i++) {
      this.leaves.push({
        x0: 14 + hash1(i * 17.1) * 140,
        y0: 10 + hash1(i * 31.3) * 30,
        speedY: 7.5 + hash1(i * 43.7) * 9.0,
        driftX: -5.5 - hash1(i * 19.9) * 8.0,
        swayAmp: 2.5 + hash1(i * 59.3) * 4.5,
        swayFreq: 1.8 + hash1(i * 73.1) * 2.2,
        phase: hash1(i * 89.7) * 18.0,
        hue: hash1(i * 97.3),
        tier: i / 68,
      });
    }

    // Snowflakes pool
    this.flakes = [];
    for (let i = 0; i < 115; i++) {
      this.flakes.push({
        x0: hash1(i * 13.3) * (W + 20),
        y0: hash1(i * 29.7) * H,
        speedY: 11 + hash1(i * 41.1) * 12,
        driftX: -4.5 - hash1(i * 53.9) * 5.0,
        swayAmp: 1.4 + hash1(i * 67.7) * 2.4,
        phase: hash1(i * 83.3) * 18.0,
        size: hash1(i * 91.1) > 0.82 ? 2 : 1,
        tier: i / 115,
      });
    }
  }

  // Seasonal progress & weights
  _seasonState(t) {
    // 0..4.8 Summer, 4.8..6.8 -> Autumn, 6.8..11.2 Autumn, 11.2..13.6 -> Winter, 13.6..17.0 Winter, 17.0..18.0 -> Summer
    const toAut = smoothstep(4.6, 6.8, t);
    const toWin = smoothstep(11.0, 13.6, t);
    const thaw = smoothstep(17.0, 18.0, t);

    let s = 1 - toAut + thaw;
    let a = toAut * (1 - toWin);
    let w = toWin * (1 - thaw);
    const sum = s + a + w;
    s /= sum;
    a /= sum;
    w /= sum;

    let label = 'summer';
    if (a >= s && a >= w) label = 'autumn';
    else if (w >= s && w >= a) label = 'winter';

    // Canopy leaf density (1.0 in summer/mid-autumn, drops to 0 in winter, regrows at thaw)
    const shed = smoothstep(10.8, 13.7, t);
    const regrow = smoothstep(17.0, 18.0, t);
    const canopy = clamp(1 - shed + regrow, 0, 1);

    // Snow accumulation
    const snowBuild = smoothstep(12.6, 15.2, t);
    const snowMelt = smoothstep(17.0, 18.0, t);
    const snow = clamp(snowBuild * (1 - snowMelt), 0, 1);

    // Leaf litter on meadow
    const litterBuild = smoothstep(6.2, 11.8, t);
    const litterFade = smoothstep(17.0, 18.0, t);
    const litter = clamp(litterBuild * (1 - litterFade), 0, 1);

    // Falling leaf intensity
    const leafIntensity =
      0.09 +
      0.78 * smoothstep(6.0, 9.2, t) * (1 - smoothstep(12.4, 14.0, t)) +
      0.12 * smoothstep(4.8, 6.2, t) * (1 - smoothstep(13.0, 14.0, t));

    // Snowfall intensity
    const snowIntensity =
      smoothstep(12.3, 14.3, t) * (1 - smoothstep(17.1, 18.0, t));

    return {
      w: { s, a, w },
      label,
      canopy,
      snow,
      litter,
      leafIntensity: clamp(leafIntensity, 0, 1),
      snowIntensity: clamp(snowIntensity, 0, 1),
    };
  }

  _setPx(x, y, r, g, b) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const idx = (y * W + x) << 2;
    this.buf[idx] = r;
    this.buf[idx + 1] = g;
    this.buf[idx + 2] = b;
    this.buf[idx + 3] = 255;
  }

  _blendPx(x, y, r, g, b, alpha) {
    if (x < 0 || x >= W || y < 0 || y >= H || alpha <= 0) return;
    const a = alpha > 1 ? 1 : alpha;
    const idx = (y * W + x) << 2;
    const inv = 1 - a;
    this.buf[idx] = this.buf[idx] * inv + r * a;
    this.buf[idx + 1] = this.buf[idx + 1] * inv + g * a;
    this.buf[idx + 2] = this.buf[idx + 2] * inv + b * a;
    this.buf[idx + 3] = 255;
  }

  _addPx(x, y, r, g, b, strength = 1) {
    if (x < 0 || x >= W || y < 0 || y >= H || strength <= 0) return;
    const idx = (y * W + x) << 2;
    this.buf[idx] = Math.min(255, this.buf[idx] + r * strength);
    this.buf[idx + 1] = Math.min(255, this.buf[idx + 1] + g * strength);
    this.buf[idx + 2] = Math.min(255, this.buf[idx + 2] + b * strength);
  }

  _drawLineAA(x0, y0, x1, y1, r, g, b, alpha = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    const count = Math.max(1, Math.ceil(steps));
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      const fx = lerp(x0, x1, f);
      const fy = lerp(y0, y1, f);
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const wx = fx - ix;
      const wy = fy - iy;
      this._blendPx(ix, iy, r, g, b, (1 - wx) * (1 - wy) * alpha);
      this._blendPx(ix + 1, iy, r, g, b, wx * (1 - wy) * alpha);
      this._blendPx(ix, iy + 1, r, g, b, (1 - wx) * wy * alpha);
      this._blendPx(ix + 1, iy + 1, r, g, b, wx * wy * alpha);
    }
  }

  render(t) {
    const st = this._seasonState(t);
    const { w, canopy, snow, litter } = st;

    // 1. Sky + Distant Treeline
    const skyTop = blendWeights(w, [44, 86, 130], [72, 62, 92], [36, 48, 66]);
    const skyMid = blendWeights(w, [118, 174, 198], [156, 102, 86], [70, 92, 114]);
    const skyHor = blendWeights(w, [198, 224, 196], [228, 162, 102], [142, 166, 188]);
    const treeCol = blendWeights(w, [46, 92, 74], [108, 72, 52], [58, 74, 92]);

    for (let y = 0; y < 50; y++) {
      const gy = y / 49;
      const base =
        gy < 0.55
          ? mixRGB(skyTop, skyMid, gy / 0.55)
          : mixRGB(skyMid, skyHor, (gy - 0.55) / 0.45);

      for (let x = 0; x < W; x++) {
        // Warm sun glow in top-left
        const dx = x - 14;
        const dy = y - 6;
        const sunDist = Math.sqrt(dx * dx + dy * dy);
        const sunGlow = Math.max(0, 1 - sunDist / 48) * (1 - w.w * 0.85);
        let r = base[0] + sunGlow * 55;
        let g = base[1] + sunGlow * 42;
        let b = base[2] + sunGlow * 18;

        // Distant treeline silhouette
        if (y >= this.treeLine[x]) {
          const depth = clamp((y - this.treeLine[x]) / 8, 0, 1);
          const haze = 0.52 + depth * 0.35;
          r = lerp(r, treeCol[0], haze);
          g = lerp(g, treeCol[1], haze);
          b = lerp(b, treeCol[2], haze);
        }

        // Subtle grain
        const gNoise = (hash2(x, y) - 0.5) * 4;
        this._setPx(x, y, clamp(r + gNoise, 0, 255), clamp(g + gNoise, 0, 255), clamp(b + gNoise, 0, 255));
      }
    }

    // 2. Lake (y = 49 .. shoreY)
    const waterDeep = blendWeights(w, [24, 104, 120], [24, 70, 86], [28, 42, 58]);
    const waterLit = blendWeights(w, [70, 178, 178], [110, 120, 108], [62, 82, 102]);

    for (let x = 0; x < W; x++) {
      const syMax = Math.ceil(this.shoreY[x]);
      for (let y = 49; y <= syMax && y < H; y++) {
        const dy = y - 49;
        const refY = Math.max(0, 48 - Math.round(dy * 0.72));
        const ripple = Math.sin(y * 0.72 - t * 2.5 + x * 0.085) * (0.8 + dy * 0.045);
        const rx = clamp(Math.round(x + ripple), 0, W - 1);
        const refIdx = (refY * W + rx) << 2;
        const refR = this.buf[refIdx];
        const refG = this.buf[refIdx + 1];
        const refB = this.buf[refIdx + 2];

        // Sunlit path across water
        const sunAxis = 24 + dy * 0.9;
        const sunBand = Math.exp(-Math.pow((x - sunAxis) / (18 + dy * 0.45), 2)) * (1 - w.w * 0.85);
        const waterBase = mixRGB(waterDeep, waterLit, clamp(0.22 + sunBand * 0.78, 0, 1));

        // Blend reflection + water tint + ripple scanline
        const refMix = clamp(0.46 - dy * 0.005, 0.16, 0.48);
        const waveLine = Math.sin(y * 1.15 - t * 3.1 + Math.sin(x * 0.12)) > 0.82 ? 12 * (1 - w.w * 0.7) : 0;

        // Willow shadow reflection on right water
        const rightShadow = x > 112 ? clamp((x - 112) / 36, 0, 0.45) : 0;

        let r = lerp(waterBase[0], refR, refMix) * (1 - rightShadow) + waveLine;
        let g = lerp(waterBase[1], refG, refMix) * (1 - rightShadow) + waveLine;
        let b = lerp(waterBase[2], refB, refMix) * (1 - rightShadow * 0.7) + waveLine;

        this._setPx(x, y, clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255));
      }
    }

    // 3. Lake Sparkles
    let sparkleCount = 0;
    const sparkleVis = clamp(1 - smoothstep(12.2, 13.5, t) + smoothstep(17.2, 18.0, t), 0, 1);
    if (sparkleVis > 0.02) {
      const spCol = blendWeights(w, [225, 252, 244], [255, 224, 155], [190, 215, 235]);
      for (const sp of this.sparkles) {
        const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * sp.freq + sp.phase), 3.4);
        const br = pulse * sp.strength * sparkleVis;
        if (br > 0.2) {
          sparkleCount++;
          this._addPx(sp.x, sp.y, spCol[0], spCol[1], spCol[2], br * 0.92);
          if (br > 0.65) {
            this._addPx(sp.x - 1, sp.y, spCol[0], spCol[1], spCol[2], br * 0.28);
            this._addPx(sp.x + 1, sp.y, spCol[0], spCol[1], spCol[2], br * 0.28);
          }
        }
      }
    }

    // 4. Leaping Fish (Summer)
    if (w.s > 0.35) {
      this._drawFish(t, w.s);
    }

    // 5. Swing Kinematics (needed for meadow shadow & drawing swing)
    const swingAngleDeg =
      1.35 * Math.sin(t * 1.48) + 0.42 * Math.sin(t * 2.35 + 0.7);
    const swingRad = (swingAngleDeg * Math.PI) / 180;
    const pivotLeft = [77, 19];
    const pivotRight = [91, 19];
    const ropeLen = 61;
    const seatLx = pivotLeft[0] + Math.sin(swingRad) * ropeLen;
    const seatLy = pivotLeft[1] + Math.cos(swingRad) * ropeLen;
    const seatRx = pivotRight[0] + Math.sin(swingRad) * ropeLen;
    const seatRy = pivotRight[1] + Math.cos(swingRad) * ropeLen;
    const seatCenterX = (seatLx + seatRx) * 0.5;

    // 6. Sloped Meadow Foreground
    const grassDark = blendWeights(w, [26, 78, 42], [78, 66, 30], [52, 62, 68]);
    const grassLit = blendWeights(w, [134, 198, 72], [166, 134, 52], [96, 112, 122]);
    const snowDark = [138, 164, 194];
    const snowBright = [232, 242, 252];

    for (let x = 0; x < W; x++) {
      const sy = Math.floor(this.shoreY[x]);
      for (let y = sy; y < H; y++) {
        const depth = (y - sy) / Math.max(1, H - sy);
        const tex = hash2(x, y) * 0.16 + Math.sin(x * 0.14 + y * 0.22) * 0.08;

        // Dappled sunlit patches on left/mid meadow
        const dapple1 = Math.exp(-Math.pow((x - 30 - Math.sin(t * 0.9) * 2) / 26, 2) - Math.pow((y - 102) / 16, 2));
        const dapple2 = Math.exp(-Math.pow((x - 66 + Math.cos(t * 1.1) * 1.5) / 18, 2) - Math.pow((y - 110) / 13, 2));
        const sunPatch = clamp((dapple1 * 0.95 + dapple2 * 0.65) * (1 - w.w * 0.8), 0, 1);

        // Canopy shadow on right + moving swing shadow
        const treeShadow = smoothstep(82, 138, x) * 0.68;
        const swingShadow =
          Math.exp(-Math.pow((x - seatCenterX) / 10, 2) - Math.pow((y - 98) / 4.5, 2)) * 0.55;
        const shade = clamp(sunPatch * 0.95 - treeShadow - swingShadow + 0.35 + tex, 0.05, 1.0);

        let col = mixRGB(grassDark, grassLit, shade);

        // Shoreline wet edge
        if (y - sy < 2) {
          col = mixRGB(col, [28, 52, 46], 0.45 * (1 - snow));
        }

        // Progressive winter snow blanket
        if (snow > 0.01) {
          const edgeThreshold = hash2(x * 0.7, y * 0.7) * 0.38 + (1 - depth) * 0.14;
          const cov = smoothstep(edgeThreshold - 0.12, edgeThreshold + 0.22, snow * 1.18);
          const sShade = clamp(0.45 + sunPatch * 0.35 - treeShadow * 0.45 - swingShadow * 0.4 + tex * 0.5, 0.1, 1.0);
          const sCol = mixRGB(snowDark, snowBright, sShade);
          col = mixRGB(col, sCol, cov);
        }

        this._setPx(x, y, col[0], col[1], col[2]);
      }
    }

    // Autumn Leaf Litter on Meadow (buried as snow builds)
    const litterVis = litter * (1 - smoothstep(0.25, 0.78, snow));
    if (litterVis > 0.02) {
      for (const l of this.litter) {
        if (l.appearAt <= litter) {
          const c =
            l.hue < 0.35
              ? [194, 72, 32]
              : l.hue < 0.72
              ? [226, 134, 42]
              : [238, 186, 66];
          this._blendPx(l.x, l.y, c[0], c[1], c[2], litterVis * 0.88);
        }
      }
    }

    // 7. Willow Trunk & Branches
    const barkDark = blendWeights(w, [34, 24, 20], [38, 25, 20], [36, 36, 44]);
    const barkLight = blendWeights(w, [86, 62, 48], [94, 64, 46], [76, 82, 94]);
    for (const p of this.woodPixels) {
      const c = mixRGB(barkDark, barkLight, p.shade);
      this._setPx(p.x, p.y, c[0], c[1], c[2]);
    }

    // 8. Hanging Willow Vines (behind & around swing)
    const twigCol = blendWeights(w, [46, 58, 36], [68, 52, 34], [58, 66, 78]);
    const sumLeafD = [34, 92, 46];
    const sumLeafL = [148, 214, 88];
    const autLeafD = [164, 52, 26];
    const autLeafL = [244, 178, 58];
    const winTwig = [78, 88, 102];

    for (const v of this.vines) {
      let prevX = v.bx;
      let prevY = v.by;
      for (let dy = 1; dy <= v.len; dy++) {
        const s = dy / v.len;
        const sway = Math.sin(t * 1.35 + v.phase + s * 1.6) * (s * s * 3.2);
        const vx = Math.round(v.bx + sway);
        const vy = v.by + dy;
        this._blendPx(vx, vy, twigCol[0], twigCol[1], twigCol[2], 0.85);
        prevX = vx;
        prevY = vy;
      }

      // Leaves along the vine
      for (const ln of v.leafNodes) {
        if (ln.shedAt > canopy) continue;
        const s = ln.dy / v.len;
        const sway = Math.sin(t * 1.35 + v.phase + s * 1.6) * (s * s * 3.2);
        const lx = Math.round(v.bx + sway + ln.ox);
        const ly = v.by + ln.dy;
        const baseL = mixRGB(sumLeafD, sumLeafL, ln.tone);
        const autL = mixRGB(autLeafD, autLeafL, ln.tone);
        const col = blendWeights(w, baseL, autL, winTwig);
        const alpha = clamp((canopy - ln.shedAt) * 5.0, 0.25, 0.92);
        this._blendPx(lx, ly, col[0], col[1], col[2], alpha);
        if (ln.rx > 1) {
          this._blendPx(lx + 1, ly, col[0], col[1], col[2], alpha * 0.7);
        }
      }
    }

    // 9. Rope Swing
    const ropeCol = blendWeights(w, [176, 152, 124], [186, 154, 118], [156, 168, 184]);
    this._drawLineAA(pivotLeft[0], pivotLeft[1], seatLx, seatLy, ropeCol[0], ropeCol[1], ropeCol[2], 0.92);
    this._drawLineAA(pivotRight[0], pivotRight[1], seatRx, seatRy, ropeCol[0], ropeCol[1], ropeCol[2], 0.92);

    // Wooden plank seat
    const woodTop = blendWeights(w, [168, 112, 68], [178, 116, 64], [134, 108, 88]);
    const woodBot = [86, 52, 32];
    const sx0 = Math.round(seatLx - 1);
    const sx1 = Math.round(seatRx + 1);
    const syPlank = Math.round((seatLy + seatRy) * 0.5);
    for (let px = sx0; px <= sx1; px++) {
      this._setPx(px, syPlank, woodTop[0], woodTop[1], woodTop[2]);
      this._setPx(px, syPlank + 1, woodBot[0], woodBot[1], woodBot[2]);
      if (snow > 0.35 && px > sx0 && px < sx1) {
        const sAlpha = smoothstep(0.35, 0.72, snow);
        this._blendPx(px, syPlank - 1, 234, 244, 255, sAlpha * 0.92);
      }
    }

    // 10. Upper Canopy Foliage Clusters
    for (const c of this.canopyClusters) {
      if (c.shedAt > canopy) continue;
      const swayX = Math.sin(t * 1.4 + c.phase) * 0.65;
      const cx = Math.round(c.x + swayX);
      const cy = Math.round(c.y);
      const baseL = mixRGB(sumLeafD, sumLeafL, c.tone);
      const autL = mixRGB(autLeafD, autLeafL, c.tone);
      const col = blendWeights(w, baseL, autL, winTwig);
      const alpha = clamp((canopy - c.shedAt) * 4.5, 0.25, 0.95);
      const ir = Math.ceil(c.rad);
      for (let oy = -ir; oy <= ir; oy++) {
        for (let ox = -ir; ox <= ir; ox++) {
          if (ox * ox + oy * oy <= c.rad * c.rad) {
            this._blendPx(cx + ox, cy + oy, col[0], col[1], col[2], alpha * 0.85);
          }
        }
      }
    }

    // 11. Diagonal Sunbeams (Summer & Autumn)
    const beamPower = clamp(1 - w.w * 1.05, 0, 1);
    if (beamPower > 0.02) {
      const beamCol = blendWeights(w, [255, 244, 198], [255, 206, 134], [180, 200, 220]);
      const rays = [
        { offset: 4, width: 12, phase: 0.4 },
        { offset: 28, width: 15, phase: 1.7 },
        { offset: 54, width: 10, phase: 3.1 },
      ];
      for (const ray of rays) {
        const flicker = 0.72 + 0.28 * Math.sin(t * 1.15 + ray.phase);
        for (let y = 0; y < H - 8; y++) {
          const center = ray.offset + y * 0.68;
          const fadeY = (1 - y / H) * 0.13 * beamPower * flicker;
          for (let x = Math.floor(center - ray.width); x <= Math.ceil(center + ray.width); x++) {
            const d = Math.abs(x - center) / ray.width;
            if (d < 1) {
              const s = (1 - d * d) * fadeY;
              this._addPx(x, y, beamCol[0], beamCol[1], beamCol[2], s);
            }
          }
        }
      }
    }

    // 12. Butterfly (Summer)
    if (w.s > 0.45) {
      this._drawButterfly(t, w.s);
    }

    // 13. Falling Leaves & Snowflakes
    let activeCount = 0;
    let particleMode = 'leaves';

    if (st.snowIntensity > 0.15 && t > 12.2) {
      particleMode = 'flakes';
      for (const f of this.flakes) {
        if (f.tier > st.snowIntensity) continue;
        const fy = (f.y0 + t * f.speedY) % (H + 6);
        const fx = ((f.x0 + t * f.driftX + Math.sin(t * 1.8 + f.phase) * f.swayAmp) % W + W) % W;
        const ix = Math.round(fx);
        const iy = Math.round(fy);
        if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
          activeCount++;
          const bright = f.size > 1 ? 0.92 : 0.72;
          this._blendPx(ix, iy, 232, 244, 255, bright);
          if (f.size > 1) {
            this._blendPx(ix + 1, iy, 200, 224, 248, 0.45);
          }
        }
      }
    } else {
      particleMode = 'leaves';
      for (const lf of this.leaves) {
        if (lf.tier > st.leafIntensity) continue;
        const age = (t + lf.phase) % 9.0;
        const py = lf.y0 + age * lf.speedY;
        const px = lf.x0 + age * lf.driftX + Math.sin(age * lf.swayFreq + lf.phase) * lf.swayAmp;
        const ix = Math.round(px);
        const iy = Math.round(py);
        if (ix >= 0 && ix < W && iy >= 0 && iy < H && iy < this.shoreY[clamp(ix, 0, W - 1)] + 24) {
          activeCount++;
          const sumC = [122, 198, 72];
          const autC =
            lf.hue < 0.35 ? [216, 78, 34] : lf.hue < 0.72 ? [242, 148, 46] : [250, 204, 76];
          const col = mixRGB(sumC, autC, clamp(w.a + w.w * 0.9, 0, 1));
          this._blendPx(ix, iy, col[0], col[1], col[2], 0.95);
        }
      }
    }

    // Flush to offscreen lowCanvas & paint dot-matrix on main canvas
    this.lowCtx.putImageData(this.imgData, 0, 0);
    this._blitDotMatrix();

    return {
      season: st.label,
      sparkles: sparkleCount,
      particleLabel: particleMode,
      particles: activeCount,
      swingDeg: swingAngleDeg,
      weights: w,
    };
  }

  _drawFish(t, alpha) {
    // Two gentle arcs during summer
    const windows = [
      [1.2, 2.55],
      [3.35, 4.65],
    ];
    for (const [start, end] of windows) {
      if (t >= start && t <= end) {
        const u = (t - start) / (end - start);
        const fx = lerp(38, 54, u);
        const fy = 71 - Math.sin(u * Math.PI) * 10.5;
        const ix = Math.round(fx);
        const iy = Math.round(fy);
        const dirY = Math.cos(u * Math.PI) * -1;
        this._blendPx(ix, iy, 224, 248, 255, alpha * 0.95);
        this._blendPx(ix - 1, Math.round(iy - dirY * 0.6), 172, 224, 240, alpha * 0.82);
        this._blendPx(ix + 1, Math.round(iy + dirY * 0.6), 245, 255, 255, alpha * 0.85);
        // Splash droplets at entry/exit
        if (u < 0.22 || u > 0.78) {
          this._blendPx(ix - 2, 70, 220, 248, 255, alpha * 0.7);
          this._blendPx(ix + 2, 69, 220, 248, 255, alpha * 0.7);
        }
      }
    }
  }

  _drawButterfly(t, alpha) {
    const bx = 24 + Math.sin(t * 1.15) * 9 + Math.cos(t * 2.1) * 3;
    const by = 92 + Math.sin(t * 2.3 + 0.5) * 4.5;
    const ix = Math.round(bx);
    const iy = Math.round(by);
    const flap = Math.sin(t * 19) > 0 ? 1 : 0;
    this._blendPx(ix, iy, 255, 232, 146, alpha * 0.96);
    if (flap) {
      this._blendPx(ix - 1, iy - 1, 255, 214, 118, alpha * 0.86);
      this._blendPx(ix + 1, iy - 1, 255, 214, 118, alpha * 0.86);
    } else {
      this._blendPx(ix, iy - 1, 255, 242, 185, alpha * 0.85);
    }
  }

  _ensureSizeAndMask() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxW = Math.max(160, Math.floor(rect.width * dpr));
    const maxH = Math.max(128, Math.floor(rect.height * dpr));

    const pitch = Math.max(4, Math.ceil(Math.max(maxW / W, maxH / H)));
    const targetW = W * pitch;
    const targetH = H * pitch;

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.canvas.style.width = '100%';
      this.canvas.style.height = '100%';
    }

    if (this.dotPitch !== pitch) {
      this.dotPitch = pitch;
      const tile = document.createElement('canvas');
      tile.width = pitch;
      tile.height = pitch;
      const tctx = tile.getContext('2d');

      tctx.fillStyle = '#05070b';
      tctx.fillRect(0, 0, pitch, pitch);

      // Cut crisp circular dot aperture
      tctx.globalCompositeOperation = 'destination-out';
      const r = pitch * 0.42;
      const c = pitch * 0.5;
      const grad = tctx.createRadialGradient(c, c, r * 0.55, c, c, r * 1.08);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.92)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      tctx.fillStyle = grad;
      tctx.beginPath();
      tctx.arc(c, c, r * 1.1, 0, Math.PI * 2);
      tctx.fill();

      this.maskPattern = this.ctx.createPattern(tile, 'repeat');
    }
  }

  _blitDotMatrix() {
    this._ensureSizeAndMask();
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const ctx = this.ctx;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.lowCanvas, 0, 0, cw, ch);

    // Apply circular LED dot-matrix mask
    if (this.maskPattern) {
      ctx.fillStyle = this.maskPattern;
      ctx.fillRect(0, 0, cw, ch);
    }

    // Soft atmospheric LED bloom (bilinear downsample -> additive upscale)
    this.bloomCtx.clearRect(0, 0, 40, 32);
    this.bloomCtx.imageSmoothingEnabled = true;
    this.bloomCtx.drawImage(this.lowCanvas, 0, 0, 40, 32);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bloomCanvas, 0, 0, cw, ch);
    ctx.restore();
  }
}
