// CARAPACE Life Simulation Engine — physics, wall climbing, AI colony mates, vitals, particles & ripples.

import {
  add3, sub3, scale3, norm3, len3, clamp, damp, damp3, lerp, projectOntoPlane, hexToRgb,
} from './math.js';
import { resolveRoomSurface, getRoomLayout, isPointSheltered, smoothNormal } from './world.js';

const MATE_PERSONAS = [
  { name: 'Scout', shell: { huePrimary: 0.07, hueShift: 0.92, glowIntensity: 0.72 }, homeOffset: [-1.1, 1.3], speed: 1.15, phaseOffset: 0.3 },
  { name: 'Dreamer', shell: { huePrimary: 0.78, hueShift: 0.50, glowIntensity: 0.85 }, homeOffset: [0.9, 1.7], speed: 0.82, phaseOffset: 1.7 },
  { name: 'Painter', shell: { huePrimary: 0.55, hueShift: 0.88, glowIntensity: 0.88 }, homeOffset: [-1.6, 0.2], speed: 0.95, phaseOffset: 2.9 },
  { name: 'Snuggler', shell: { huePrimary: 0.36, hueShift: 0.14, glowIntensity: 0.78 }, homeOffset: [0.5, 0.9], speed: 0.74, phaseOffset: 4.1 },
];

export class CarapaceSim {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.time = 1.0;
    this.worldTime = 0.72;
    this.roomId = 'kitchen';
    this.visionOn = false;
    this.visionBlend = 0;
    this.harmony = 36;
    this.crumbsFed = 0;
    this.braveSparks = 0;
    this.nodes = [];
    this.nestItems = [];
    this.glyphs = [];
    this.memories = [];
    this.peers = new Map();
    this.ripples = [];
    this.particles = [];
    this.threat = { active: 0, x: -6, timer: 24, warned: false, dir: 1, shelteredHit: false };
    this.stepRippleTimer = 0;
    this.nestSparkTimer = 0;
    this.glyphKindIndex = 0;
    this.glyphKinds = ['food', 'home', 'wonder'];

    this.player = {
      name: 'Luma',
      pos: [-0.85, 0.0, 1.65],
      normal: [0, 1, 0],
      targetNormal: [0, 1, 0],
      forward: [0.68, 0, -0.73],
      speed: 0,
      walkPhase: 0,
      carrying: null,
      energy: 92,
      hunger: 88,
      joy: 84,
      sheltered: false,
      shell: {
        shellPreset: 'opal',
        huePrimary: 0.49,
        hueShift: 0.86,
        glowIntensity: 0.78,
        antennaGlow: 0.85,
      },
    };

    this.mates = MATE_PERSONAS.map((m, i) => ({
      ...m,
      pos: [-1.4 + i * 0.9, 0, 0.4 + (i % 2) * 1.1],
      normal: [0, 1, 0],
      forward: [Math.cos(i), 0, Math.sin(i)],
      speed: 0,
      walkPhase: i * 1.2,
      target: [0, 0, 0],
      waitTimer: 0.5 + i * 0.6,
      carrying: null,
      rallyTimer: 0,
    }));

    this._seedAmbientParticles();
  }

  loadRoomState(data) {
    this.roomId = data.room.id;
    this.worldTime = data.room.worldTime;
    this.harmony = data.room.harmony;
    this.crumbsFed = data.room.crumbsFed;
    this.nodes = data.nodes || [];
    this.nestItems = data.nestItems || [];
    this.glyphs = data.glyphs || [];
    this.memories = data.memories || [];
    this.peers.clear();

    const layout = getRoomLayout(this.roomId);
    this.player.pos = [layout.nestPos[0] - 1.6, 0, layout.nestPos[2] + 2.4];
    this.player.pos[0] = clamp(this.player.pos[0], -3.2, 3.2);
    this.player.pos[2] = clamp(this.player.pos[2], -2.8, 2.8);
    this.player.normal = [0, 1, 0];
    this.player.targetNormal = [0, 1, 0];
    this.player.carrying = null;

    this.mates.forEach((m, i) => {
      m.pos = [
        clamp(layout.nestPos[0] + m.homeOffset[0], -3.8, 3.8),
        0,
        clamp(layout.nestPos[2] + m.homeOffset[1], -3.6, 3.6),
      ];
      m.target = [...m.pos];
    });
    this.addRipple(this.player.pos[0], this.player.pos[2], 0);
  }

  applyProfile(profile) {
    this.player.name = profile.displayName || this.player.name;
    this.player.shell = {
      shellPreset: profile.shellPreset,
      huePrimary: profile.huePrimary,
      hueShift: profile.hueShift,
      glowIntensity: profile.glowIntensity,
      antennaGlow: profile.antennaGlow,
    };
  }

  update(dt, input, camForward) {
    this.time += dt;
    this.visionBlend = damp(this.visionBlend, this.visionOn ? 1 : 0, 5.5, dt);

    const layout = getRoomLayout(this.roomId);
    this._updatePlayer(dt, input, camForward, layout);
    this._updateMates(dt, layout);
    this._updateThreat(dt, layout);
    this._updateParticles(dt, layout);
    this._pruneRipples();
  }

  _updatePlayer(dt, input, camForward, layout) {
    const p = this.player;
    const isFloor = p.targetNormal[1] > 0.65;
    let moveDir = [0, 0, 0];

    if (input.mx !== 0 || input.mz !== 0) {
      if (isFloor) {
        // Intuitive camera-relative floor steering
        const fwd = norm3(projectOntoPlane(camForward, [0, 1, 0]), [0, 0, -1]);
        const right = norm3([ -fwd[2], 0, fwd[0] ], [1, 0, 0]);
        moveDir = add3(scale3(fwd, input.mz), scale3(right, input.mx));
      } else {
        // Intuitive climbing! W climbs UP the wall, S climbs down, A/D strafe across wall
        const up = [0, 1, 0];
        const right = norm3([
          p.targetNormal[2],
          0,
          -p.targetNormal[0],
        ], [1, 0, 0]);
        moveDir = add3(scale3(up, input.mz), scale3(right, input.mx));
      }
      moveDir = norm3(moveDir, [0, 0, 0]);
    }

    const wantDash = input.dash && p.energy > 8;
    const targetSpeed = len3(moveDir) > 0.1 ? (wantDash ? 3.55 : 2.15) : 0;
    p.speed = damp(p.speed, targetSpeed, 11, dt);

    if (wantDash && p.speed > 2.2) {
      p.energy = Math.max(0, p.energy - dt * 11);
      if (Math.random() < 0.45) {
        this._spawnBurst(p.pos[0], p.pos[1] + 0.15, p.pos[2], 1, [0.55, 0.92, 1.0], 0.18, 0.5);
      }
    }

    if (p.speed > 0.05) {
      if (len3(moveDir) > 0.05) {
        p.forward = norm3(damp3(p.forward, moveDir, 10, dt), p.forward);
      }
      const nextPos = add3(p.pos, scale3(p.forward, p.speed * dt));
      const res = resolveRoomSurface(p.pos, p.targetNormal, nextPos);
      p.pos = res.pos;
      p.targetNormal = res.normal;
      p.walkPhase += dt * p.speed * 7.2;

      this.stepRippleTimer += dt * p.speed;
      if (this.stepRippleTimer > 0.85 && p.normal[1] > 0.65) {
        this.stepRippleTimer = 0;
        if (this.visionOn) {
          this.addRipple(p.pos[0], p.pos[2], 0);
        }
      }
    }

    p.normal = smoothNormal(p.normal, p.targetNormal, dt);
    p.sheltered = isPointSheltered(p.pos, layout);

    // Gentle living vitals (cozy WolfQuest-inspired rhythm!)
    p.hunger = clamp(p.hunger - dt * 0.42, 12, 100);
    if (p.sheltered) {
      p.energy = clamp(p.energy + dt * 9.5, 0, 100);
      p.joy = clamp(p.joy + dt * 2.4, 0, 100);
    } else {
      p.energy = clamp(p.energy + dt * 1.4, 0, 100);
    }

    // Check active world collectibles (only when close on floor / low wall)
    if (!p.carrying) {
      for (const node of this.nodes) {
        if (!node.active) continue;
        const d = Math.hypot(p.pos[0] - node.x, p.pos[1] - 0.1, p.pos[2] - node.z);
        if (d < 0.62) {
          p.carrying = { ...node };
          p.hunger = clamp(p.hunger + (node.kind === 'honey' ? 22 : 14), 0, 100);
          p.joy = clamp(p.joy + (node.kind === 'treasure' ? 18 : 8), 0, 100);
          this.addRipple(node.x, node.z, 2);
          this._spawnBurst(node.x, 0.25, node.z, 18, hexToRgb(node.color), 0.24, 1.3);
          this.cb.onPickup?.(node);
          break;
        }
      }
    }

    // Deposit carried crumb/honey/treasure at the cozy bottle-cap nest!
    const distNest = Math.hypot(p.pos[0] - layout.nestPos[0], p.pos[2] - layout.nestPos[2]);
    if (p.carrying && p.pos[1] < 0.7 && distNest < 1.05) {
      const delivered = p.carrying;
      p.carrying = null;
      p.energy = 100;
      p.joy = 100;
      this.addRipple(layout.nestPos[0], layout.nestPos[2], 2);
      this._spawnBurst(layout.nestPos[0], 0.45, layout.nestPos[2], 26, hexToRgb(delivered.color), 0.28, 1.8);
      this.cb.onDeliver?.(delivered);
    }
  }

  _updateMates(dt, layout) {
    for (const m of this.mates) {
      if (m.rallyTimer > 0) {
        m.rallyTimer -= dt;
        m.target = [this.player.pos[0] + m.homeOffset[0] * 0.45, 0, this.player.pos[2] + m.homeOffset[1] * 0.45];
      } else {
        m.waitTimer -= dt;
        if (m.waitTimer <= 0) {
          m.waitTimer = 2.4 + Math.random() * 3.8;
          if (this.threat.active > 0.3) {
            m.target = [layout.nestPos[0] + m.homeOffset[0] * 0.35, 0, layout.nestPos[2] + 0.55];
          } else if (Math.random() < 0.42 && this.glyphs.length > 0) {
            const g = this.glyphs[Math.floor(Math.random() * this.glyphs.length)];
            m.target = [g.x, 0, g.z];
          } else if (Math.random() < 0.45) {
            const active = this.nodes.filter((n) => n.active);
            if (active.length > 0) {
              const pick = active[Math.floor(Math.random() * active.length)];
              m.target = [pick.x, 0, pick.z];
            }
          } else {
            m.target = [clamp((Math.random() - 0.5) * 6.8, -3.7, 3.7), 0, clamp((Math.random() - 0.5) * 6.2, -3.4, 3.4)];
          }
        }
      }

      const to = [m.target[0] - m.pos[0], 0, m.target[2] - m.pos[2]];
      const dist = Math.hypot(to[0], to[2]);
      if (dist > 0.35) {
        const dir = [to[0] / dist, 0, to[2] / dist];
        m.forward = norm3(damp3(m.forward, dir, 6, dt), m.forward);
        const wantSpeed = m.rallyTimer > 0 ? 1.5 : 0.85;
        m.speed = damp(m.speed, wantSpeed, 4, dt);
        const moveSpd = Math.min(dist, (m.rallyTimer > 0 ? 1.55 : 0.88) * dt);
        m.pos[0] = clamp(m.pos[0] + dir[0] * moveSpd, -4.0, 4.0);
        m.pos[2] = clamp(m.pos[2] + dir[2] * moveSpd, -3.8, 3.6);
        m.walkPhase += dt * (m.rallyTimer > 0 ? 10 : 6);
      } else {
        m.speed = damp(m.speed, 0, 7, dt);
      }
    }

    // Gentle personal-space separation so colony mates form a graceful shimmering ring!
    for (let i = 0; i < this.mates.length; i++) {
      const a = this.mates[i];
      for (let j = i + 1; j < this.mates.length; j++) {
        const b = this.mates[j];
        const dx = b.pos[0] - a.pos[0];
        const dz = b.pos[2] - a.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.95) {
          const push = (0.95 - d) * 1.4 * dt;
          const nx = dx / d, nz = dz / d;
          a.pos[0] = clamp(a.pos[0] - nx * push, -4.0, 4.0);
          a.pos[2] = clamp(a.pos[2] - nz * push, -3.8, 3.6);
          b.pos[0] = clamp(b.pos[0] + nx * push, -4.0, 4.0);
          b.pos[2] = clamp(b.pos[2] + nz * push, -3.8, 3.6);
        }
      }
      const pdx = a.pos[0] - this.player.pos[0];
      const pdz = a.pos[2] - this.player.pos[2];
      const pd = Math.hypot(pdx, pdz);
      if (pd > 0.001 && pd < 0.85) {
        const push = (0.85 - pd) * 2.2 * dt;
        a.pos[0] = clamp(a.pos[0] + (pdx / pd) * push, -4.0, 4.0);
        a.pos[2] = clamp(a.pos[2] + (pdz / pd) * push, -3.8, 3.6);
      }
    }
  }

  _updateThreat(dt, layout) {
    const th = this.threat;
    th.timer -= dt;
    if (th.timer <= 0 && th.active <= 0) {
      th.active = 1;
      th.x = th.dir > 0 ? -5.8 : 5.8;
      th.shelteredHit = false;
      this.addRipple(0, 0, 1);
      this.cb.onThreatStart?.();
    }
    if (th.active > 0) {
      th.x += th.dir * dt * 2.1;
      const dist = Math.abs(this.player.pos[0] - th.x);
      if (dist < 0.85 && !this.player.sheltered && !th.shelteredHit) {
        th.shelteredHit = true;
        this.player.joy = Math.max(20, this.player.joy - 10);
        this.addRipple(this.player.pos[0], this.player.pos[2], 1);
        this.cb.onToast?.('Whoosh! Slip under the bottle-cap nest or climb the wall!');
      } else if (dist < 1.2 && this.player.sheltered && !th.shelteredHit) {
        th.shelteredHit = true;
        this.braveSparks += 1;
        this.player.joy = clamp(this.player.joy + 10, 0, 100);
        this.cb.onToast?.(this.player.pos[1] > 1.1 ? 'Wall-climb dodge! +1 Brave Spark' : 'Cozy nest shelter! +1 Brave Spark');
      }
      if ((th.dir > 0 && th.x > 6.2) || (th.dir < 0 && th.x < -6.2)) {
        th.active = 0;
        th.dir *= -1;
        th.timer = 28 + Math.random() * 14;
      }
    }
    void layout;
  }

  triggerChirp() {
    this.addRipple(this.player.pos[0], this.player.pos[2], 0);
    this._spawnBurst(this.player.pos[0], this.player.pos[1] + 0.25, this.player.pos[2], 14, [0.42, 0.96, 1.0], 0.2, 1.4);
    for (const m of this.mates) m.rallyTimer = 5.5;
    this.player.joy = clamp(this.player.joy + 4, 0, 100);
  }

  cycleGlyphKind() {
    this.glyphKindIndex = (this.glyphKindIndex + 1) % this.glyphKinds.length;
    return this.glyphKinds[this.glyphKindIndex];
  }

  currentGlyphKind() {
    return this.glyphKinds[this.glyphKindIndex];
  }

  addRipple(x, z, kind = 0) {
    this.ripples.unshift({ x, z, startTime: this.time, kind });
    if (this.ripples.length > 6) this.ripples.length = 6;
  }

  _pruneRipples() {
    this.ripples = this.ripples.filter((r) => this.time - r.startTime < 3.4);
  }

  getNearestActiveNode() {
    let best = null, bestD = Infinity;
    for (const n of this.nodes) {
      if (!n.active) continue;
      const d = Math.hypot(this.player.pos[0] - n.x, this.player.pos[2] - n.z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  _seedAmbientParticles() {
    // Floating sunlit dust motes + conservatory fireflies + gentle window rain
    for (let i = 0; i < 95; i++) {
      const isRain = i < 36;
      this.particles.push({
        ambient: true,
        isRain,
        x: (Math.random() - 0.5) * 8.8,
        y: Math.random() * 3.8 + 0.1,
        z: isRain ? -4.2 + Math.random() * 2.2 : (Math.random() - 0.5) * 8.2,
        vx: isRain ? 0.15 : (Math.random() - 0.5) * 0.12,
        vy: isRain ? -(2.2 + Math.random() * 1.4) : (Math.random() - 0.5) * 0.08 + 0.03,
        vz: isRain ? 0.06 : (Math.random() - 0.5) * 0.12,
        r: isRain ? 0.72 : 1.0,
        g: isRain ? 0.92 : 0.85,
        b: isRain ? 1.0 : 0.52,
        size: isRain ? 0.12 : 0.1 + Math.random() * 0.12,
        alpha: isRain ? 0.42 : 0.45 + Math.random() * 0.4,
        life: 999,
      });
    }
  }

  _spawnBurst(x, y, z, count, color, size, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.7;
      const s = speed * (0.4 + Math.random() * 0.75);
      this.particles.push({
        ambient: false,
        x, y, z,
        vx: Math.cos(a) * Math.sin(elev) * s,
        vy: Math.abs(Math.cos(elev)) * s + 0.35,
        vz: Math.sin(a) * Math.sin(elev) * s,
        r: color[0], g: color[1], b: color[2],
        size: size * (0.7 + Math.random() * 0.6),
        alpha: 0.95,
        life: 0.75 + Math.random() * 0.65,
        maxLife: 1.4,
      });
    }
    if (this.particles.length > 310) {
      this.particles.splice(95, this.particles.length - 310);
    }
  }

  _updateParticles(dt, layout) {
    this.nestSparkTimer += dt;
    if (this.nestSparkTimer > 0.36) {
      this.nestSparkTimer = 0;
      this._spawnBurst(layout.nestPos[0], 0.36, layout.nestPos[2] + 0.42, 1, [1.0, 0.78, 0.36], 0.14, 0.28);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      if (pt.ambient) {
        if (pt.isRain) {
          if (pt.y < 0.05) {
            pt.y = 3.9;
            pt.x = (Math.random() - 0.5) * 6.5;
          }
        } else {
          if (pt.y > 3.9) pt.y = 0.25;
          if (pt.y < 0.15) pt.y = 3.7;
          if (pt.x > 4.4) pt.x = -4.4;
          if (pt.x < -4.4) pt.x = 4.4;
          if (pt.z > 4.2) pt.z = -4.2;
          if (pt.z < -4.2) pt.z = 4.2;
        }
      } else {
        pt.vy -= 1.4 * dt;
        pt.life -= dt;
        pt.alpha = clamp(pt.life / pt.maxLife, 0, 1);
        if (pt.life <= 0) this.particles.splice(i, 1);
      }
    }
  }
}
