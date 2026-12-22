// CARAPACE — Level 01: The Shattered Nave (Main Orchestrator, Input, Sandbox Tools & Pause Screen).

import { GlassRenderer } from './renderer.js';
import { GlassPhysicsSim } from './physics.js';
import { GlassAudio } from './audio.js';
import { damp3, clamp } from './math.js';
import { LEVEL_01 } from './level1.js';

const canvas = document.getElementById('world-canvas');
const renderer = new GlassRenderer(canvas);
const audio = new GlassAudio();

let mode = 'title'; // 'title' | 'playing' | 'paused' | 'won'
let camYaw = 0.0;
let camPitch = 0.34;
let camDist = 5.4;
let camEye = [0, 2.35, 9.2];
let camTarget = [0, 0.9, -2.5];
let bestRun = null;

const input = { mx: 0, mz: 0, jumpPressed: false, dashPressed: false };
const keys = new Set();

let sim = null;
sim = new GlassPhysicsSim({
  onClink(intensity) { audio.playClink(intensity); },
  onJump() { audio.playJump(); },
  onGlassDash() { audio.playDash(); },
  onShatter(big) {
    audio.playShatter(big);
    if (!big) flashStatus('GLASS SHATTERED');
  },
  onReset() {
    updateHUD();
  },
  async onLevelComplete(stats) {
    mode = 'won';
    const winOverlay = document.getElementById('win-screen');
    document.getElementById('win-time').textContent = `${stats.durationSec.toFixed(2)}s`;
    document.getElementById('win-panes').textContent = String(stats.panesShattered);
    document.getElementById('win-knocked').textContent = String(stats.propsKnocked);
    document.getElementById('win-spawned').textContent = String(stats.spawnedCount);
    winOverlay.classList.add('open');
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ levelId: LEVEL_01.id, playerName: 'Glass Knight', ...stats }),
      });
      const data = await res.json();
      if (data.runs?.[0]) {
        bestRun = data.runs[0];
        document.getElementById('best-time').textContent = `${bestRun.durationSec.toFixed(2)}s`;
      }
    } catch {
      // Offline fallback works seamlessly
    }
  },
});

async function loadRecords() {
  try {
    const res = await fetch(`/api/runs?levelId=${LEVEL_01.id}`);
    const data = await res.json();
    if (data.runs?.[0]) {
      bestRun = data.runs[0];
      const bt = document.getElementById('best-time');
      if (bt) bt.textContent = `${bestRun.durationSec.toFixed(2)}s`;
    }
  } catch {
    // Offline ok
  }
}

let flashTimer = null;
function flashStatus(msg) {
  const el = document.getElementById('flash-banner');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1400);
}

function setPaused(paused) {
  if (mode !== 'playing' && mode !== 'paused') return;
  sim.paused = paused;
  mode = paused ? 'paused' : 'playing';
  document.getElementById('pause-screen').classList.toggle('open', paused);
  document.getElementById('pause-time').textContent = `${sim.runTime.toFixed(2)}s`;
  document.getElementById('pause-panes').textContent = String(sim.stats.panesShattered);
  document.getElementById('pause-props').textContent = String(sim.stats.propsKnocked);
}

function selectTool(toolNum) {
  sim.selectedTool = toolNum;
  for (const btn of document.querySelectorAll('.tool-slot')) {
    btn.classList.toggle('active', Number(btn.dataset.tool) === toolNum);
  }
  if (mode === 'playing') {
    if (toolNum === 2) { sim.spawnCubeAhead(); flashStatus('DROPPED GLASS CUBE'); }
    if (toolNum === 3) { sim.spawnOrbAhead(); flashStatus('ROLLED GLASS ORB'); }
    if (toolNum === 4) { sim.triggerShatterPulse(); flashStatus('SHATTER PULSE'); }
  }
}

function updateHUD() {
  if (!sim) return;
  document.getElementById('hud-timer').textContent = `${sim.runTime.toFixed(2)}s`;
  document.getElementById('hud-panes').textContent = String(sim.stats.panesShattered);
  document.getElementById('hud-knocked').textContent = String(sim.stats.propsKnocked);
  document.getElementById('hud-slow').classList.toggle('show', sim.slowMo);
}

// ---- Wire Buttons ----
document.getElementById('start-btn').addEventListener('click', () => {
  mode = 'playing';
  sim.paused = false;
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('hud').classList.add('active');
  audio.unlock();
  audio.playShatter(false);
  flashStatus('SHATTER THE ALTAR SEAL');
});

document.getElementById('btn-pause').addEventListener('click', () => setPaused(true));
document.getElementById('btn-resume').addEventListener('click', () => setPaused(false));
document.getElementById('btn-restart').addEventListener('click', () => {
  sim.resetLevel();
  setPaused(false);
  flashStatus('LEVEL RESET');
});
document.getElementById('btn-quit').addEventListener('click', () => {
  sim.resetLevel();
  sim.paused = false;
  mode = 'title';
  document.getElementById('pause-screen').classList.remove('open');
  document.getElementById('win-screen').classList.remove('open');
  document.getElementById('hud').classList.remove('active');
  document.getElementById('title-screen').classList.remove('hidden');
});

document.getElementById('toggle-slowmo').addEventListener('change', (e) => {
  sim.slowMo = e.target.checked;
  updateHUD();
});
document.getElementById('toggle-film').addEventListener('change', (e) => {
  renderer.filmRaw = e.target.checked ? 0.85 : 0.25;
  document.getElementById('film-grain').classList.toggle('raw', e.target.checked);
});
document.getElementById('toggle-audio').addEventListener('change', (e) => {
  audio.setEnabled(e.target.checked);
});

document.getElementById('win-replay').addEventListener('click', () => {
  sim.resetLevel();
  mode = 'playing';
  document.getElementById('win-screen').classList.remove('open');
});
document.getElementById('win-sandbox').addEventListener('click', () => {
  mode = 'playing';
  document.getElementById('win-screen').classList.remove('open');
  flashStatus('FREE SANDBOX MODE — SPAWN WITH 2 / 3 / 4');
});

for (const btn of document.querySelectorAll('.tool-slot')) {
  btn.addEventListener('click', () => selectTool(Number(btn.dataset.tool)));
}

// ---- Keyboard & Mouse ----
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') {
    if (mode === 'playing') setPaused(true);
    else if (mode === 'paused') setPaused(false);
    return;
  }
  if (mode === 'title' && (k === 'enter' || k === ' ')) {
    document.getElementById('start-btn').click();
    return;
  }
  if (mode !== 'playing') return;

  if (k === ' ') {
    e.preventDefault();
    input.jumpPressed = true;
  } else if (k === 'shift') {
    input.dashPressed = true;
  } else if (k === 'r') {
    sim.resetLevel();
    flashStatus('LEVEL RESET');
  } else if (k === 't') {
    sim.slowMo = !sim.slowMo;
    document.getElementById('toggle-slowmo').checked = sim.slowMo;
    flashStatus(sim.slowMo ? 'SLOW-MO 0.34×' : 'NORMAL SPEED');
  } else if (k === '1') selectTool(1);
  else if (k === '2') selectTool(2);
  else if (k === '3') selectTool(3);
  else if (k === '4') selectTool(4);

  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

let dragging = false, lx = 0, ly = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging || mode !== 'playing') return;
  camYaw -= (e.clientX - lx) * 0.0065;
  camPitch = clamp(camPitch + (e.clientY - ly) * 0.005, 0.14, 0.85);
  lx = e.clientX; ly = e.clientY;
});
canvas.addEventListener('wheel', (e) => {
  if (mode !== 'playing') return;
  e.preventDefault();
  camDist = clamp(camDist + e.deltaY * 0.004, 3.0, 10.5);
}, { passive: false });

// ---- Main Loop ----
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (mode === 'playing') {
    input.mx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    input.mz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  } else {
    input.mx = 0; input.mz = 0;
  }

  const camFwd = [camTarget[0] - camEye[0], 0, camTarget[2] - camEye[2]];
  sim.step(dt, input, camFwd);

  // Camera framing
  let wantEye, wantTarget;
  if (mode === 'title') {
    // Raw 1985 theatrical hero composition: low dramatic angle looking past the Stained-Glass Cockroach
    // straight down the moonlit flagstones through the glass barrier toward the towering Shattered Rose Window!
    const sway = Math.sin(now * 0.00035) * 0.65;
    wantEye = [sway + 1.15, 1.55, 7.65];
    wantTarget = [0, 1.65, -4.6];
  } else {
    wantTarget = [sim.player.pos[0], sim.player.pos[1] + 0.72, sim.player.pos[2] - 1.2];
    wantEye = [
      sim.player.pos[0] + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
      Math.max(0.95, sim.player.pos[1] + Math.sin(camPitch) * camDist + 0.75),
      sim.player.pos[2] + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
    ];
  }

  const shakeAmt = sim.paused ? 0 : sim.shake * 0.24;
  const sx = (Math.random() - 0.5) * shakeAmt;
  const sy = (Math.random() - 0.5) * shakeAmt;
  camEye = damp3(camEye, wantEye, mode === 'title' ? 2.5 : 8.5, dt);
  camTarget = damp3(camTarget, wantTarget, mode === 'title' ? 2.5 : 10.0, dt);

  renderer.render(sim, [camEye[0] + sx, camEye[1] + sy, camEye[2]], camTarget);
  if (mode === 'playing') updateHUD();
  requestAnimationFrame(loop);
}

loadRecords();
requestAnimationFrame(loop);
