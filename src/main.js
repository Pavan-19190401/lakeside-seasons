import { LakesideRenderer, LOOP_DURATION } from './renderer.js';
import { CodePanel } from './codePanel.js';
import { AmbientAudio } from './audio.js';

const SEASON_ANCHORS = {
  summer: { start: 0.0, end: 4.8 },
  autumn: { start: 6.8, end: 11.2 },
  winter: { start: 13.6, end: 17.0 },
};

const SEASON_COLORS = {
  summer: { dot: '#68d391', glow: 'rgba(104, 211, 145, 0.65)', text: '#a4e4b5' },
  autumn: { dot: '#f6ad55', glow: 'rgba(246, 173, 85, 0.65)', text: '#fbd38d' },
  winter: { dot: '#90cdf4', glow: 'rgba(144, 205, 244, 0.65)', text: '#bee3f8' },
};

const canvas = document.getElementById('sceneCanvas');
const hudTime = document.getElementById('hudTime');
const hudSeason = document.getElementById('hudSeason');
const hudSparkles = document.getElementById('hudSparkles');
const hudParticleLabel = document.getElementById('hudParticleLabel');
const hudParticles = document.getElementById('hudParticles');
const hudSwing = document.getElementById('hudSwing');
const seasonDot = document.getElementById('seasonDot');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');

const codePanelEl = document.getElementById('codePanel');
const codeScrollEl = document.getElementById('codeScroll');

const seasonButtons = Array.from(document.querySelectorAll('[data-season]'));
const playPauseBtn = document.getElementById('playPauseBtn');
const soundBtn = document.getElementById('soundBtn');
const openShareBtn = document.getElementById('openShareBtn');

// Dedication elements
const dedicationOverlay = document.getElementById('dedicationOverlay');
const dedicationTo = document.getElementById('dedicationTo');
const dedicationNote = document.getElementById('dedicationNote');

// Share Modal elements
const shareModal = document.getElementById('shareModal');
const closeShareBtn = document.getElementById('closeShareBtn');
const inputTo = document.getElementById('inputTo');
const inputNote = document.getElementById('inputNote');
const inputSeason = document.getElementById('inputSeason');
const shareUrlOutput = document.getElementById('shareUrlOutput');
const copyLinkBtn = document.getElementById('copyLinkBtn');
const nativeShareBtn = document.getElementById('nativeShareBtn');

const renderer = new LakesideRenderer(canvas);
const codePanel = new CodePanel(codePanelEl, codeScrollEl);
const audio = new AmbientAudio();

// Parse URL params for personalized link sharing
const params = new URLSearchParams(window.location.search);
let mode = params.get('season');
if (!['auto', 'summer', 'autumn', 'winter'].includes(mode)) {
  mode = 'auto';
}
let t = mode === 'auto' ? 0 : SEASON_ANCHORS[mode].start;
let paused = false;

function applyDedicationFromParams() {
  const to = (params.get('to') || '').trim();
  const note = (params.get('note') || '').trim();
  if (to || note) {
    dedicationOverlay.classList.remove('hidden');
    dedicationTo.textContent = to ? `for ${to}` : '';
    dedicationTo.style.display = to ? 'block' : 'none';
    dedicationNote.textContent = note;
    dedicationNote.style.display = note ? 'block' : 'none';
  }
}

function setSeasonMode(nextMode) {
  mode = nextMode;
  seasonButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.season === mode);
  });
  if (mode !== 'auto') {
    const anchor = SEASON_ANCHORS[mode];
    if (t < anchor.start || t > anchor.end) {
      t = anchor.start;
    }
  }
}

seasonButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    setSeasonMode(btn.dataset.season);
  });
});

playPauseBtn.addEventListener('click', () => {
  paused = !paused;
  playPauseBtn.textContent = paused ? 'play' : 'pause';
  statusText.textContent = paused ? 'paused · 30 fps' : 'running · 30 fps';
  statusDot.style.opacity = paused ? '0.4' : '1';
});

soundBtn.addEventListener('click', () => {
  const on = audio.toggle();
  soundBtn.textContent = on ? 'sound: on' : 'sound: off';
  soundBtn.classList.toggle('active', on);
});

// Share / Personalize Modal Logic
function buildShareUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  const toVal = inputTo.value.trim();
  const noteVal = inputNote.value.trim();
  const seasonVal = inputSeason.value;
  if (toVal) url.searchParams.set('to', toVal);
  if (noteVal) url.searchParams.set('note', noteVal);
  if (seasonVal && seasonVal !== 'auto') url.searchParams.set('season', seasonVal);
  shareUrlOutput.value = url.toString();
}

openShareBtn.addEventListener('click', () => {
  inputTo.value = params.get('to') || '';
  inputNote.value = params.get('note') || '';
  inputSeason.value = mode;
  buildShareUrl();
  if (navigator.share) {
    nativeShareBtn.classList.remove('hidden');
  }
  shareModal.classList.remove('hidden');
});

closeShareBtn.addEventListener('click', () => {
  shareModal.classList.add('hidden');
});

shareModal.addEventListener('click', (e) => {
  if (e.target === shareModal) {
    shareModal.classList.add('hidden');
  }
});

[inputTo, inputNote, inputSeason].forEach((el) => {
  el.addEventListener('input', buildShareUrl);
  el.addEventListener('change', buildShareUrl);
});

copyLinkBtn.addEventListener('click', async () => {
  const link = shareUrlOutput.value;
  try {
    await navigator.clipboard.writeText(link);
    copyLinkBtn.textContent = 'copied!';
    setTimeout(() => {
      copyLinkBtn.textContent = 'copy link to send';
    }, 1800);
  } catch {
    shareUrlOutput.select();
    document.execCommand('copy');
    copyLinkBtn.textContent = 'copied!';
    setTimeout(() => {
      copyLinkBtn.textContent = 'copy link to send';
    }, 1800);
  }
});

nativeShareBtn.addEventListener('click', async () => {
  try {
    await navigator.share({
      title: 'lakeside.py — summer, autumn & winter',
      text: inputNote.value.trim() || 'summer, autumn & winter',
      url: shareUrlOutput.value,
    });
  } catch {
    // User cancelled share sheet
  }
});

// Initialize state
applyDedicationFromParams();
setSeasonMode(mode);

// 30 FPS Simulation Loop
const TARGET_FPS = 30;
const FRAME_MS = 1000 / TARGET_FPS;
let lastPerf = performance.now();
let accum = 0;

function updateHUD(stats, timeSec) {
  hudTime.textContent = `t ${timeSec.toFixed(2).padStart(5, '0')}s`;
  hudSeason.textContent = stats.season;
  hudSparkles.textContent = String(stats.sparkles);
  hudParticleLabel.textContent = stats.particleLabel;
  hudParticles.textContent = String(stats.particles);

  const sign = stats.swingDeg >= 0 ? '+' : '-';
  hudSwing.textContent = `${sign}${Math.abs(stats.swingDeg).toFixed(1)}°`;

  const sc = SEASON_COLORS[stats.season];
  if (sc) {
    hudSeason.style.color = sc.text;
    seasonDot.style.background = sc.dot;
    seasonDot.style.boxShadow = `0 0 8px ${sc.glow}`;
    statusDot.style.color = sc.dot;
  }
}

function step(now) {
  requestAnimationFrame(step);
  const dt = Math.min(0.1, (now - lastPerf) / 1000);
  lastPerf = now;
  accum += dt * 1000;

  if (accum < FRAME_MS * 0.9) return;
  const stepSec = accum / 1000;
  accum = 0;

  if (!paused) {
    if (mode === 'auto') {
      t = (t + stepSec) % LOOP_DURATION;
    } else {
      const anchor = SEASON_ANCHORS[mode];
      const span = anchor.end - anchor.start;
      t = anchor.start + ((t - anchor.start + stepSec) % span);
    }
  }

  const stats = renderer.render(t);
  updateHUD(stats, t);
  codePanel.update(t, LOOP_DURATION);
}

// Initial render & start loop
const initialStats = renderer.render(t);
updateHUD(initialStats, t);
codePanel.update(t, LOOP_DURATION);
requestAnimationFrame(step);
