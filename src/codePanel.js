// Original Python/NumPy-style procedural source displayed in the scrolling bottom panel.
// Mirrors the exact structure and functions of our lakeside scene renderer.

const CODE_LINES = [
  'import numpy as np',
  '',
  'W, H = 160, 128',
  'LOOP_DURATION = 18.0',
  '',
  'def blend(w, table):',
  '    """Interpolate seasonal RGB palettes across summer, autumn, winter."""',
  '    s, a, wi = w',
  '    return table[0] * s + table[1] * a + table[2] * wi',
  '',
  'def leafage(t):',
  '    shed = smoothstep(10.8, 13.7, t)',
  '    regrow = smoothstep(17.0, 18.0, t)',
  '    return np.clip(1.0 - shed + regrow, 0.0, 1.0)',
  '',
  'def snowfall(t):',
  '    build = smoothstep(12.6, 15.2, t)',
  '    melt = smoothstep(17.0, 18.0, t)',
  '    return np.clip(build * (1.0 - melt), 0.0, 1.0)',
  '',
  'def leaf_litter(t):',
  '    return np.clip(smoothstep(6.2, 11.8, t) * (1.0 - smoothstep(17.0, 18.0, t)), 0.0, 1.0)',
  '',
  'class LakesideScene:',
  '    def __init__(self, width=W, height=H):',
  '        self.w, self.h = width, height',
  '        self.wood()',
  '        self.seed_sparkles()',
  '',
  '    def wood(self):',
  '        """Build willow trunk bark, arching Bezier limbs, and swaying vine anchors."""',
  '        for y in range(16, 113):',
  '            v = (y - 16) / 96.0',
  '            cx = 148.5 - np.sin(v * np.pi * 0.85) * 4.5',
  '            half_w = 3.2 + (v ** 1.35) * 6.8',
  '            self.shade_bark(cx, y, half_w)',
  '        self.draw_limb((145, 24), (102, 11), (24, 21), r0=3.1, r1=0.7)',
  '        self.draw_limb((143, 38), (108, 27), (46, 33), r0=2.5, r1=0.65)',
  '',
  '    def lake(self, img, t, w):',
  '        """Render mirrored horizon reflections, sine water ripples, and sun sparkles."""',
  '        water_deep = blend(w, [(24, 104, 120), (24, 70, 86), (28, 42, 58)])',
  '        water_lit = blend(w, [(70, 178, 178), (110, 120, 108), (62, 82, 102)])',
  '        for x in range(self.w):',
  '            for y in range(49, self.shore_y[x]):',
  '                dy = y - 49',
  '                ripple = np.sin(y * 0.72 - t * 2.5 + x * 0.085) * (0.8 + dy * 0.045)',
  '                sun_band = np.exp(-((x - (24 + dy * 0.9)) / (18 + dy * 0.45)) ** 2)',
  '                img[y, x] = mix(water_deep, water_lit, 0.22 + sun_band * 0.78)',
  '        return self.render_sparkles(img, t, w)',
  '',
  '    def meadow(self, img, t, w, leaf, snow, seat_x):',
  '        """Sloped grass bank with dappled light, canopy shadow, litter, and snow."""',
  '        for x in range(self.w):',
  '            for y in range(self.shore_y[x], self.h):',
  '                dapple = np.exp(-((x - 30) / 26.0) ** 2 - ((y - 102) / 16.0) ** 2)',
  '                swing_sh = np.exp(-((x - seat_x) / 10.0) ** 2 - ((y - 98) / 4.5) ** 2)',
  '                shade = np.clip(dapple * 0.95 - swing_sh * 0.55 + 0.35, 0.05, 1.0)',
  '                col = mix(grass_dark, grass_lit, shade)',
  '                if snow > 0.01:',
  '                    col = mix(col, snow_col, snow_mask(x, y, snow))',
  '                img[y, x] = col',
  '',
  '    def sunbeams(self, img, t, w):',
  '        beam_power = np.clip(1.0 - w[2] * 1.05, 0.0, 1.0)',
  '        for offset, width, phase in [(4, 12, 0.4), (28, 15, 1.7), (54, 10, 3.1)]:',
  '            flicker = 0.72 + 0.28 * np.sin(t * 1.15 + phase)',
  '            self.add_diagonal_ray(img, offset, width, beam_power * flicker)',
  '',
  '    def swing(self, img, t, snow):',
  '        """Rocking willow rope swing with cedar plank and winter snow cap."""',
  '        angle = 1.35 * np.sin(t * 1.48) + 0.42 * np.sin(t * 2.35 + 0.7)',
  '        rad = np.deg2rad(angle)',
  '        seat_lx = 77 + np.sin(rad) * 61.0',
  '        seat_rx = 91 + np.sin(rad) * 61.0',
  '        self.draw_ropes(img, (77, 19), (91, 19), seat_lx, seat_rx)',
  '        self.draw_plank(img, seat_lx, seat_rx, snow)',
  '        return angle, (seat_lx + seat_rx) * 0.5',
  '',
  '    def falling(self, img, t):',
  '        """Drift autumn leaves or winter snowflakes across the willow breeze."""',
  '        if t > 12.2 and snowfall(t) > 0.15:',
  '            return self.draw_snowflakes(img, t)',
  '        return self.draw_falling_leaves(img, t)',
  '',
  '    def fish(self, img, t):',
  '        for start, end in [(1.2, 2.55), (3.35, 4.65)]:',
  '            if start <= t <= end:',
  '                u = (t - start) / (end - start)',
  '                self.draw_arc_fish(img, lerp(38, 54, u), 71 - np.sin(u * np.pi) * 10.5)',
  '',
  '    def butterfly(self, img, t):',
  '        bx = 24 + np.sin(t * 1.15) * 9 + np.cos(t * 2.1) * 3',
  '        by = 92 + np.sin(t * 2.3 + 0.5) * 4.5',
  '        self.draw_wings(img, bx, by, flap=np.sin(t * 19) > 0)',
];

const KEYWORDS = new Set([
  'import', 'as', 'def', 'class', 'return', 'for', 'in', 'range', 'if', 'and', 'or', 'not',
]);

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightLine(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('#')) {
    return `<span class="tok-com">${escapeHtml(raw)}</span>`;
  }
  if (trimmed.startsWith('"""') && trimmed.endsWith('"""')) {
    return `<span class="tok-str">${escapeHtml(raw)}</span>`;
  }

  // Tokenize carefully
  let out = '';
  const regex = /(""".*?"""|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|#.*$)/g;
  let last = 0;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    if (m.index > last) {
      out += escapeHtml(raw.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('#')) {
      out += `<span class="tok-com">${escapeHtml(tok)}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
    } else if (/^\d/.test(tok)) {
      out += `<span class="tok-num">${tok}</span>`;
    } else if (KEYWORDS.has(tok)) {
      out += `<span class="tok-kw">${tok}</span>`;
    } else if (tok === 'self') {
      out += `<span class="tok-self">self</span>`;
    } else if (tok === 'np') {
      out += `<span class="tok-np">np</span>`;
    } else {
      // Check if function definition or call
      const after = raw.slice(m.index + tok.length);
      const before = raw.slice(Math.max(0, m.index - 4), m.index);
      if (before.endsWith('def ') || before.endsWith('class ')) {
        out += `<span class="tok-def">${tok}</span>`;
      } else if (after.startsWith('(')) {
        out += `<span class="tok-fn">${tok}</span>`;
      } else {
        out += escapeHtml(tok);
      }
    }
    last = m.index + tok.length;
  }
  if (last < raw.length) {
    out += escapeHtml(raw.slice(last));
  }
  return out;
}

export class CodePanel {
  constructor(panelEl, scrollEl) {
    this.panelEl = panelEl;
    this.scrollEl = scrollEl;
    this._renderLines();
  }

  _renderLines() {
    // Duplicate sequence slightly so continuous 18s scroll loops effortlessly
    const allLines = [...CODE_LINES, '', ...CODE_LINES.slice(0, 26)];
    const html = allLines
      .map((line, idx) => {
        const lineNum = (idx % CODE_LINES.length) + 1;
        const highlighted = line ? highlightLine(line) : '&nbsp;';
        return `<div class="code-line"><span class="ln">${lineNum}</span><span class="lc">${highlighted}</span></div>`;
      })
      .join('');
    this.scrollEl.innerHTML = html;
  }

  update(t, duration) {
    const panelH = this.panelEl.clientHeight;
    const totalH = this.scrollEl.scrollHeight;
    const maxOffset = Math.max(0, totalH - panelH - 12);
    // Smooth linear progress across the 18s cycle
    const progress = (t % duration) / duration;
    const y = -progress * maxOffset;
    this.scrollEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
  }
}
