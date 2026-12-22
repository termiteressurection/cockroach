// CARAPACE Entry Point — connects the custom WebGL2 engine, simulation, procedural audio,
// live Node/SQLite/WebSocket backend, Stray-style macro camera, and minimal studio UI.

import { CarapaceRenderer } from './renderer.js';
import { CarapaceSim } from './sim.js';
import { CarapaceAudio } from './audio.js';
import { CarapaceNet } from './net.js';
import { damp, damp3, clamp, hslToRgb } from './math.js';

const canvas = document.getElementById('world-canvas');
const renderer = new CarapaceRenderer(canvas);
const audio = new CarapaceAudio();

let roomMeta = {
  id: 'kitchen',
  name: 'Emerald Kitchen',
  weather: 'sunrain',
  colors: {
    tileA: '#1d5e58', tileB: '#287166', tileWarm: '#9c5c43', grout: '#122c2a',
    neonA: '#ff5fb4', neonB: '#48f0ff', sun: '#ffd89a', fog: '#1e353d',
  },
};
let shellPresets = [];
let allRooms = [];
let onlineCount = 1;
let gameEntered = false;
let camMode = 0; // 0 = Macro Hero (Stray cam), 1 = Cathedral Vista, 2 = Orbital Showcase
let camYaw = -0.35;
let camPitch = 0.24;
let camDist = 2.85;
let camEye = [-1.9, 1.35, 3.85];
let camTarget = [-0.5, 0.35, 0.9];
let toastTimer = null;

const input = { mx: 0, mz: 0, dash: false };
const keys = new Set();

const sim = new CarapaceSim({
  async onPickup(node) {
    audio.playCollect(node.kind);
    showToast(`Picked up ${node.label} — follow the golden aurora home!`);
    updateHUD();
    try {
      const res = await net.collectNode(roomMeta.id, node.id, sim.player.name);
      if (res.ok) {
        sim.harmony = res.room.harmony;
        sim.crumbsFed = res.room.crumbsFed;
        node.active = 0;
        if (res.unlockedTreasure && !sim.nestItems.some((i) => i.itemKey === res.unlockedTreasure.itemKey)) {
          sim.nestItems.push(res.unlockedTreasure);
          showToast(`New Nest Treasure: ${res.unlockedTreasure.label}!`);
        }
        if (res.memory) sim.memories.unshift(res.memory);
        refreshMemoriesUI();
        updateHUD();
      }
    } catch {
      // Offline graceful fallback keeps local play silky
      node.active = 0;
    }
  },
  onDeliver(item) {
    audio.playNestDeposit();
    showToast(`Delivered ${item.label} to the bottle-cap sanctuary!`);
    updateHUD();
  },
  onThreatStart() {
    audio.playThreatRumble();
    showToast('Heavy shadow sweeping! Duck inside the nest or climb the wall!');
  },
  onToast(msg) {
    showToast(msg);
  },
});

const net = new CarapaceNet({
  onConnection(ok) {
    const dot = document.getElementById('conn-dot');
    const lbl = document.getElementById('conn-label');
    if (dot) dot.classList.toggle('online', ok);
    if (lbl) lbl.textContent = ok ? `${onlineCount} alive` : 'local';
  },
  onMessage(msg) {
    if (msg.type === 'welcome' || msg.type === 'presence') {
      onlineCount = msg.onlineCount || 1;
      if (Array.isArray(msg.peers)) {
        for (const p of msg.peers) sim.peers.set(p.clientId, p);
      }
      updateHUD();
    } else if (msg.type === 'peer_state' && msg.peer) {
      sim.peers.set(msg.peer.clientId, msg.peer);
    } else if (msg.type === 'peer_left') {
      sim.peers.delete(msg.clientId);
      onlineCount = msg.onlineCount || 1;
      updateHUD();
    } else if (msg.type === 'node_collected') {
      const n = sim.nodes.find((x) => x.id === msg.nodeId);
      if (n) n.active = 0;
      if (msg.room) {
        sim.harmony = msg.room.harmony;
        sim.crumbsFed = msg.room.crumbsFed;
      }
      if (msg.unlockedTreasure && !sim.nestItems.some((i) => i.itemKey === msg.unlockedTreasure.itemKey)) {
        sim.nestItems.push(msg.unlockedTreasure);
      }
      if (msg.memory) sim.memories.unshift(msg.memory);
      refreshMemoriesUI();
      updateHUD();
    } else if (msg.type === 'node_respawned' && msg.node) {
      const existing = sim.nodes.find((x) => x.id === msg.node.id);
      if (existing) existing.active = 1;
    } else if (msg.type === 'glyph_added' && msg.glyph) {
      if (!sim.glyphs.some((g) => g.id === msg.glyph.id)) {
        sim.glyphs.push(msg.glyph);
        sim.addRipple(msg.glyph.x, msg.glyph.z, 2);
      }
    } else if (msg.type === 'memory_added' && msg.memory) {
      if (!sim.memories.some((m) => m.id === msg.memory.id)) {
        sim.memories.unshift(msg.memory);
        refreshMemoriesUI();
      }
    } else if (msg.type === 'weather_changed' && msg.room) {
      roomMeta.weather = msg.room.weather;
      sim.worldTime = msg.room.worldTime;
      updateHUD();
    } else if (msg.type === 'chirp') {
      sim.addRipple(msg.x || 0, msg.z || 0, 0);
      audio.playChirp(0.2);
    } else if (msg.type === 'world_tick' && msg.clock) {
      sim.worldTime = msg.clock.worldTime;
      sim.harmony = msg.clock.harmony;
      sim.crumbsFed = msg.clock.crumbsFed;
      roomMeta.weather = msg.clock.weather;
    }
  },
});

// ---- Bootstrap backend & UI ----
async function init() {
  try {
    const [profile, rooms, state] = await Promise.all([
      net.fetchProfile(),
      net.fetchRooms(),
      net.fetchRoomState('kitchen'),
    ]);
    allRooms = rooms;
    shellPresets = state.shellPresets || [];
    roomMeta = state.room;
    sim.applyProfile(profile);
    sim.loadRoomState(state);
    onlineCount = state.room.onlineCount || 1;
    net.connectWS('kitchen');
    populateShellStudio(profile);
    populateRoomsList();
    refreshMemoriesUI();
    updateHUD();
  } catch (err) {
    console.warn('Backend unavailable, starting standalone local diorama:', err);
    showToast('Running in local standalone mode');
  }
}

async function switchRoom(roomId) {
  try {
    const state = await net.fetchRoomState(roomId);
    roomMeta = state.room;
    sim.loadRoomState(state);
    net.connectWS(roomId);
    populateRoomsList();
    refreshMemoriesUI();
    updateHUD();
    closeOverlay('rooms-dialog');
    showToast(`Entered ${roomMeta.name}`);
  } catch {
    showToast('Could not switch room right now');
  }
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function updateHUD() {
  const roomBtn = document.getElementById('room-name');
  if (roomBtn) roomBtn.textContent = roomMeta.name;
  const harmonyFill = document.getElementById('harmony-fill');
  if (harmonyFill) harmonyFill.style.width = `${sim.harmony}%`;
  const energyFill = document.getElementById('energy-fill');
  if (energyFill) energyFill.style.width = `${Math.round(sim.player.energy)}%`;
  const hungerFill = document.getElementById('hunger-fill');
  if (hungerFill) hungerFill.style.width = `${Math.round(sim.player.hunger)}%`;
  const crumbsEl = document.getElementById('crumbs-count');
  if (crumbsEl) crumbsEl.textContent = String(sim.crumbsFed);
  const treasureEl = document.getElementById('treasure-count');
  if (treasureEl) treasureEl.textContent = `${sim.nestItems.length}/8`;
  const connLbl = document.getElementById('conn-label');
  if (connLbl) connLbl.textContent = net.connected ? `${onlineCount} alive` : 'local';
  const visionBtn = document.getElementById('btn-vision');
  if (visionBtn) visionBtn.classList.toggle('active', sim.visionOn);
  const carryEl = document.getElementById('carry-pill');
  if (carryEl) {
    carryEl.classList.toggle('visible', Boolean(sim.player.carrying));
    if (sim.player.carrying) carryEl.textContent = `Carrying: ${sim.player.carrying.label} → Nest`;
  }
  const surfEl = document.getElementById('surface-chip');
  if (surfEl) {
    const onWall = sim.player.normal[1] < 0.65;
    surfEl.textContent = onWall ? 'Climbing Wall' : sim.player.sheltered ? 'Sheltered' : 'Cathedral Floor';
  }
}

function populateShellStudio(profile) {
  const nameInput = document.getElementById('roach-name-input');
  const hueP = document.getElementById('hue-primary');
  const hueS = document.getElementById('hue-shift');
  const glow = document.getElementById('glow-intensity');
  const grid = document.getElementById('preset-grid');

  if (nameInput) nameInput.value = profile.displayName || sim.player.name;
  if (hueP) hueP.value = String(profile.huePrimary);
  if (hueS) hueS.value = String(profile.hueShift);
  if (glow) glow.value = String(profile.glowIntensity);

  if (grid && shellPresets.length > 0) {
    grid.innerHTML = '';
    for (const preset of shellPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-swatch';
      const [r1, g1, b1] = hslToRgb(preset.huePrimary, 0.85, 0.56).map((v) => Math.round(v * 255));
      const [r2, g2, b2] = hslToRgb(preset.hueShift, 0.88, 0.62).map((v) => Math.round(v * 255));
      btn.innerHTML = `<span class="swatch-orb" style="background:linear-gradient(135deg,rgb(${r1},${g1},${b1}),rgb(${r2},${g2},${b2}))"></span><span>${preset.name}</span>`;
      btn.addEventListener('click', () => {
        sim.player.shell = { ...preset, shellPreset: preset.id };
        if (hueP) hueP.value = String(preset.huePrimary);
        if (hueS) hueS.value = String(preset.hueShift);
        if (glow) glow.value = String(preset.glowIntensity);
        audio.playChirp(0.3);
        saveCurrentProfile();
      });
      grid.appendChild(btn);
    }
  }
}

async function saveCurrentProfile() {
  try {
    await net.saveProfile({
      displayName: sim.player.name,
      shellPreset: sim.player.shell.shellPreset,
      huePrimary: sim.player.shell.huePrimary,
      hueShift: sim.player.shell.hueShift,
      glowIntensity: sim.player.shell.glowIntensity,
      antennaGlow: sim.player.shell.antennaGlow,
    });
  } catch {
    // Silent local fallback
  }
}

function populateRoomsList() {
  const wrap = document.getElementById('rooms-list');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (const r of allRooms) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'room-card' + (r.id === roomMeta.id ? ' current' : '');
    card.style.setProperty('--accent-a', r.colors?.neonA || '#ff5fb4');
    card.style.setProperty('--accent-b', r.colors?.neonB || '#48f0ff');
    card.innerHTML = `
      <div class="room-card-title">${r.name}${r.id === roomMeta.id ? ' · Here' : ''}</div>
      <div class="room-card-sub">${r.subtitle}</div>
    `;
    card.addEventListener('click', () => switchRoom(r.id));
    wrap.appendChild(card);
  }
}

function refreshMemoriesUI() {
  const treasuresWrap = document.getElementById('nest-treasures');
  if (treasuresWrap) {
    if (sim.nestItems.length === 0) {
      treasuresWrap.innerHTML = `<div class="empty-note">Gather glowing crystals around the room to crown the bottle-cap nest.</div>`;
    } else {
      treasuresWrap.innerHTML = sim.nestItems
        .map((it) => `<span class="treasure-chip"><i style="background:${it.color}"></i>${it.label}</span>`)
        .join('');
    }
  }
  const list = document.getElementById('memory-list');
  if (list) {
    list.innerHTML = sim.memories.slice(0, 14).map((m) => `
      <div class="memory-row">
        <div class="memory-text">${escapeHtml(m.text)}</div>
        <div class="memory-meta">${escapeHtml(m.author)}</div>
      </div>
    `).join('');
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openOverlay(id) {
  for (const el of document.querySelectorAll('.studio-overlay')) {
    el.classList.remove('open');
  }
  const target = document.getElementById(id);
  if (target) target.classList.add('open');
}

function closeOverlay(id) {
  const target = document.getElementById(id);
  if (target) target.classList.remove('open');
}

// ---- Actions & Controls ----
function toggleVision() {
  sim.visionOn = !sim.visionOn;
  audio.playVisionToggle(sim.visionOn);
  if (sim.visionOn) {
    sim.addRipple(sim.player.pos[0], sim.player.pos[2], 0);
    showToast('Antennae Vision — aurora scents & soundwaves revealed');
  }
  updateHUD();
}

function doChirp() {
  sim.triggerChirp();
  audio.playChirp();
  net.sendChirp({ x: sim.player.pos[0], y: sim.player.pos[1], z: sim.player.pos[2], color: '#56f5ff' });
  showToast('Chirp! Your colony mates hear your call.');
}

async function paintGlyph() {
  const kind = sim.cycleGlyphKind();
  const colors = { food: '#ffbe55', home: '#ff7ea8', wonder: '#7ef7ff' };
  const payload = {
    kind,
    x: sim.player.pos[0],
    y: sim.player.pos[1],
    z: sim.player.pos[2],
    nx: sim.player.normal[0],
    ny: sim.player.normal[1],
    nz: sim.player.normal[2],
    color: colors[kind],
    author: sim.player.name,
  };
  audio.playGlyph();
  sim.addRipple(payload.x, payload.z, 2);
  try {
    const res = await net.addGlyph(roomMeta.id, payload);
    if (res.glyph && !sim.glyphs.some((g) => g.id === res.glyph.id)) {
      sim.glyphs.push(res.glyph);
    }
    showToast(`Painted ${kind} scent glyph (saved to colony memory)`);
  } catch {
    sim.glyphs.push({ id: Date.now(), ...payload });
  }
}

function cycleCamera() {
  camMode = (camMode + 1) % 3;
  const names = ['Stray Macro Cam', 'Cathedral Vista', 'Orbital Showcase'];
  showToast(names[camMode]);
}

// ---- Wire Events ----
document.getElementById('enter-btn')?.addEventListener('click', () => {
  gameEntered = true;
  document.getElementById('title-veil')?.classList.add('dismissed');
  document.getElementById('hud')?.classList.add('active');
  audio.unlock();
  doChirp();
});

document.getElementById('btn-vision')?.addEventListener('click', () => toggleVision());
document.getElementById('btn-chirp')?.addEventListener('click', () => doChirp());
document.getElementById('btn-glyph')?.addEventListener('click', () => paintGlyph());
document.getElementById('btn-cam')?.addEventListener('click', () => cycleCamera());
document.getElementById('btn-audio')?.addEventListener('click', (e) => {
  const on = audio.toggle();
  e.currentTarget.classList.toggle('active', on);
  e.currentTarget.textContent = on ? 'Sound On' : 'Muted';
});

document.getElementById('btn-shell')?.addEventListener('click', () => openOverlay('shell-dialog'));
document.getElementById('btn-nest')?.addEventListener('click', () => { refreshMemoriesUI(); openOverlay('nest-dialog'); });
document.getElementById('btn-room')?.addEventListener('click', () => { populateRoomsList(); openOverlay('rooms-dialog'); });

for (const closeBtn of document.querySelectorAll('[data-close]')) {
  closeBtn.addEventListener('click', () => closeOverlay(closeBtn.dataset.close));
}

// Live Shell Studio sliders
for (const id of ['hue-primary', 'hue-shift', 'glow-intensity']) {
  document.getElementById(id)?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (id === 'hue-primary') sim.player.shell.huePrimary = val;
    if (id === 'hue-shift') sim.player.shell.hueShift = val;
    if (id === 'glow-intensity') sim.player.shell.glowIntensity = val;
  });
  document.getElementById(id)?.addEventListener('change', () => saveCurrentProfile());
}
document.getElementById('roach-name-input')?.addEventListener('change', (e) => {
  const v = e.target.value.trim();
  if (v) {
    sim.player.name = v.slice(0, 24);
    saveCurrentProfile();
    showToast(`Shell identity saved as ${sim.player.name}`);
  }
});

// Memory wall posting
document.getElementById('memory-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const inp = document.getElementById('memory-input');
  const text = inp?.value.trim();
  if (!text) return;
  inp.value = '';
  try {
    const res = await net.addMemory(roomMeta.id, text, sim.player.name);
    if (res.memory && !sim.memories.some((m) => m.id === res.memory.id)) {
      sim.memories.unshift(res.memory);
    }
    refreshMemoriesUI();
    audio.playChirp(0.15);
    showToast('Pinned to the Colony Memory Wall');
  } catch {
    showToast('Memory saved locally');
  }
});

// Weather/sky mood buttons
for (const wb of document.querySelectorAll('[data-weather]')) {
  wb.addEventListener('click', async () => {
    const weather = wb.dataset.weather;
    const targetTime = weather === 'neon' ? 0.08 : weather === 'golden' ? 0.44 : weather === 'mist' ? 0.56 : 0.72;
    roomMeta.weather = weather;
    sim.worldTime = targetTime;
    audio.playVisionToggle(weather === 'neon');
    try {
      await net.setWeather(roomMeta.id, weather, targetTime);
      showToast(`Atmosphere shifted to ${wb.textContent}`);
    } catch {
      // local fallback
    }
  });
}

// Keyboard controls
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    for (const el of document.querySelectorAll('.studio-overlay')) el.classList.remove('open');
    return;
  }
  if (!gameEntered && (k === 'enter' || k === ' ')) {
    document.getElementById('enter-btn')?.click();
    return;
  }
  keys.add(k);
  if (k === 'q') toggleVision();
  else if (k === 'e') doChirp();
  else if (k === 'f') paintGlyph();
  else if (k === 'c') cycleCamera();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// Pointer orbit & zoom
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
});
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  camYaw -= dx * 0.006;
  camPitch = clamp(camPitch + dy * 0.005, 0.06, 0.92);
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camDist = clamp(camDist + e.deltaY * 0.0035, 1.35, 7.6);
}, { passive: false });

// ---- Main 60fps Engine Loop ----
let lastTs = performance.now();
let hudTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  // Read keyboard vector
  if (gameEntered && !document.querySelector('.studio-overlay.open')) {
    input.mx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    input.mz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    input.dash = keys.has('shift');
  } else {
    input.mx = 0; input.mz = 0; input.dash = false;
  }

  const camForward = [camTarget[0] - camEye[0], camTarget[1] - camEye[1], camTarget[2] - camEye[2]];
  sim.update(dt, input, camForward);

  // Camera framing
  let desiredEye, desiredTarget;
  if (!gameEntered || camMode === 2) {
    // Sweeping museum-grade key-art hero framing showing iridescent roach, honey mirrors, window light & bottle-cap nest!
    const orbit = !gameEntered ? Math.sin(sim.time * 0.16) * 0.18 - 0.16 : sim.time * 0.25 + camYaw;
    const rad = !gameEntered ? 3.55 : 4.65;
    desiredTarget = [0.25, 0.42, -1.1];
    desiredEye = [
      sim.player.pos[0] * 0.25 + Math.sin(orbit) * rad,
      !gameEntered ? 1.12 : 1.75,
      sim.player.pos[2] * 0.25 + Math.cos(orbit) * rad + 0.55,
    ];
  } else if (camMode === 1) {
    desiredTarget = [0.0, 0.5, -1.1];
    desiredEye = [Math.sin(camYaw) * 5.9, 2.75 + Math.sin(camPitch) * 1.4, Math.cos(camYaw) * 5.4 + 0.8];
  } else {
    // Stray-style intimate macro follow camera
    desiredTarget = [sim.player.pos[0], sim.player.pos[1] + 0.28, sim.player.pos[2]];
    desiredEye = [
      desiredTarget[0] + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
      Math.max(0.28, desiredTarget[1] + Math.sin(camPitch) * camDist + 0.28),
      desiredTarget[2] + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
    ];
    // Keep camera inside open front cathedral space so walls never block your view
    desiredEye[0] = clamp(desiredEye[0], -4.2, 4.2);
    desiredEye[2] = clamp(desiredEye[2], -3.8, 5.2);
  }

  camEye = damp3(camEye, desiredEye, gameEntered ? 5.5 : 2.2, dt);
  camTarget = damp3(camTarget, desiredTarget, gameEntered ? 6.5 : 2.2, dt);

  audio.updateAmbient(roomMeta.weather, sim.visionOn, sim.player.speed, dt);
  renderer.render(sim, roomMeta, camEye, camTarget);

  if (gameEntered) {
    net.sendState({
      name: sim.player.name,
      x: sim.player.pos[0], y: sim.player.pos[1], z: sim.player.pos[2],
      nx: sim.player.normal[0], ny: sim.player.normal[1], nz: sim.player.normal[2],
      fx: sim.player.forward[0], fy: sim.player.forward[1], fz: sim.player.forward[2],
      speed: sim.player.speed,
      huePrimary: sim.player.shell.huePrimary,
      hueShift: sim.player.shell.hueShift,
      glowIntensity: sim.player.shell.glowIntensity,
      carrying: sim.player.carrying?.color || null,
      vision: sim.visionOn,
    }, dt);
  }

  hudTimer += dt;
  if (hudTimer > 0.2) {
    hudTimer = 0;
    updateHUD();
  }

  requestAnimationFrame(frame);
}

init();
requestAnimationFrame(frame);
