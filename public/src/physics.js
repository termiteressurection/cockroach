// Custom 3D Sandbox Physics Engine for CARAPACE — Level 01: The Shattered Nave.
// Handles jumping, heavy glass-ram dashing, dynamic rigid-body cubes/dominoes/orbs/glass panes,
// seesaw plank torque & launching, shatter debris shards, hit-stop, and screen shake!

import { clamp, add3, sub3, scale3, norm3, len3, damp } from './math.js';
import { LEVEL_01 } from './level1.js';

const GRAVITY = -21.0;

export class GlassPhysicsSim {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.time = 1.0;
    this.runTime = 0;
    this.paused = false;
    this.slowMo = false;
    this.infiniteSpawn = true;
    this.levelWon = false;
    this.hitStop = 0;
    this.shake = 0;
    this.stats = { panesShattered: 0, propsKnocked: 0, spawnedCount: 0 };
    this.selectedTool = 1; // 1=Ram, 2=Drop Glass Cube, 3=Drop Brass Orb, 4=Shatter Pulse
    this.nextId = 1;
    this.resetLevel();
  }

  resetLevel() {
    this.runTime = 0;
    this.levelWon = false;
    this.hitStop = 0;
    this.shake = 0;
    this.stats = { panesShattered: 0, propsKnocked: 0, spawnedCount: 0 };
    this.solids = LEVEL_01.solids.map((s) => ({ ...s }));
    this.seesaw = { ...LEVEL_01.seesaw, angVel: 0 };
    this.props = LEVEL_01.props.map((p) => this._makeProp(p));
    this.shards = [];
    this.sparks = [];
    this.player = {
      pos: [...LEVEL_01.playerSpawn],
      vel: [0, 0, 0],
      forward: [0, 0, -1],
      grounded: true,
      speed: 0,
      walkPhase: 0,
      dashTimer: 0,
      dashCooldown: 0,
      wingFlare: 0,
      radius: 0.42,
      height: 0.48,
    };
    this.knockedSet = new Set();
    this.cb.onReset?.();
  }

  _makeProp(p) {
    const isOrb = p.kind === 'orb';
    const isPane = p.kind === 'glass_pane';
    const isSeal = p.kind === 'altar_seal';
    const isDomino = p.kind === 'domino';
    return {
      id: this.nextId++,
      kind: p.kind,
      x: p.x, y: p.y, z: p.z,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      sx: isOrb ? p.radius * 2 : p.sx,
      sy: isOrb ? p.radius * 2 : p.sy,
      sz: isOrb ? p.radius * 2 : p.sz,
      radius: isOrb ? p.radius : Math.max(p.sx, p.sz) * 0.5,
      mass: isOrb ? 2.4 : isDomino ? 1.15 : isPane || isSeal ? 999 : p.kind === 'pew' ? 3.2 : 1.35,
      staticBody: isPane || isSeal,
      seed: p.seed ?? Math.random() * 10,
      broken: false,
      startX: p.x, startY: p.y, startZ: p.z,
      tiltTipped: false,
    };
  }

  getFloorHeight(x, z, footY = 0.5) {
    let h = 0.0;
    for (const s of this.solids) {
      const hx = s.sx * 0.5 + 0.2;
      const hz = s.sz * 0.5 + 0.2;
      if (Math.abs(x - s.x) <= hx && Math.abs(z - s.z) <= hz) {
        const top = s.y + s.sy * 0.5;
        if (top <= footY + 0.42 && top > h) h = top;
      }
    }
    // Seesaw deck support!
    const ss = this.seesaw;
    if (Math.abs(x - ss.x) <= ss.width * 0.55 && Math.abs(z - ss.z) <= ss.halfLen + 0.15) {
      const dz = z - ss.z;
      const top = ss.pivotY + Math.sin(ss.angle) * dz + ss.thick * 0.5;
      if (top <= footY + 0.55 && top > h) h = top;
    }
    // Walkable dynamic glass cubes & pews (you can stack & climb!)
    for (const p of this.props) {
      if (p.broken || p.kind === 'orb' || p.kind === 'glass_pane' || p.kind === 'altar_seal') continue;
      if (p.kind === 'domino' && Math.abs(p.rx) > 0.65) continue;
      if (Math.abs(x - p.x) <= p.sx * 0.5 + 0.16 && Math.abs(z - p.z) <= p.sz * 0.5 + 0.16) {
        const top = p.y + p.sy * 0.5;
        if (top <= footY + 0.36 && top > h) h = top;
      }
    }
    return h;
  }

  step(rawDt, input, camForward) {
    if (this.paused) return;
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - rawDt);
      return;
    }
    const dt = rawDt * (this.slowMo ? 0.34 : 1.0);
    this.time += dt;
    if (!this.levelWon) this.runTime += dt;
    this.shake = Math.max(0, this.shake - rawDt * 2.8);

    this._stepPlayer(dt, input, camForward);
    this._stepSeesaw(dt);
    this._stepProps(dt);
    this._stepShards(dt);
  }

  _stepPlayer(dt, input, camForward) {
    const pl = this.player;
    pl.dashCooldown = Math.max(0, pl.dashCooldown - dt);
    pl.dashTimer = Math.max(0, pl.dashTimer - dt);

    const fwd = norm3([camForward[0], 0, camForward[2]], [0, 0, -1]);
    const right = norm3([-fwd[2], 0, fwd[0]], [1, 0, 0]);
    let move = [0, 0, 0];
    if (input.mx !== 0 || input.mz !== 0) {
      move = norm3(add3(scale3(fwd, input.mz), scale3(right, input.mx)), [0, 0, 0]);
      pl.forward = norm3([
        damp(pl.forward[0], move[0], 14, dt),
        0,
        damp(pl.forward[2], move[2], 14, dt),
      ], pl.forward);
    }

    if (input.dashPressed && pl.dashCooldown <= 0) {
      const dir = len3(move) > 0.1 ? move : pl.forward;
      pl.vel[0] = dir[0] * 10.6;
      pl.vel[2] = dir[2] * 10.6;
      pl.vel[1] = Math.max(pl.vel[1], 2.2);
      pl.dashTimer = 0.24;
      pl.dashCooldown = 0.55;
      pl.wingFlare = 1.0;
      this.cb.onGlassDash?.();
      this._spawnSparks(pl.pos[0], pl.pos[1] + 0.25, pl.pos[2], 10);
    }
    input.dashPressed = false;

    const targetSpd = pl.dashTimer > 0 ? 10.6 : 4.85;
    if (pl.dashTimer <= 0) {
      const tx = move[0] * targetSpd;
      const tz = move[2] * targetSpd;
      pl.vel[0] = damp(pl.vel[0], tx, pl.grounded ? 13 : 4, dt);
      pl.vel[2] = damp(pl.vel[2], tz, pl.grounded ? 13 : 4, dt);
    }

    if (input.jumpPressed && pl.grounded) {
      pl.vel[1] = 8.4;
      pl.grounded = false;
      pl.wingFlare = 0.85;
      this.cb.onJump?.();
    }
    input.jumpPressed = false;

    pl.vel[1] += GRAVITY * dt;
    pl.pos[0] += pl.vel[0] * dt;
    pl.pos[1] += pl.vel[1] * dt;
    pl.pos[2] += pl.vel[2] * dt;

    // Room bounds
    const b = LEVEL_01.bounds;
    pl.pos[0] = clamp(pl.pos[0], b.minX + pl.radius, b.maxX - pl.radius);
    pl.pos[2] = clamp(pl.pos[2], b.minZ + pl.radius, b.maxZ - pl.radius);

    // Pillar & altar solid XZ push-out
    for (const s of this.solids) {
      if (pl.pos[1] >= s.y + s.sy * 0.5 - 0.1) continue;
      if (pl.pos[1] + pl.height <= s.y - s.sy * 0.5) continue;
      this._pushCircleFromBox(pl.pos, pl.radius, s);
    }

    // Floor & stacked surface landing
    const floorY = this.getFloorHeight(pl.pos[0], pl.pos[2], pl.pos[1]);
    if (pl.pos[1] <= floorY) {
      if (pl.vel[1] < -5.5) {
        this.shake = Math.max(this.shake, 0.18);
        this.cb.onClink?.(0.5);
      }
      pl.pos[1] = floorY;
      pl.vel[1] = 0;
      pl.grounded = true;
    } else {
      pl.grounded = false;
    }

    pl.speed = Math.hypot(pl.vel[0], pl.vel[2]);
    pl.walkPhase += dt * (pl.speed * 4.2 + (pl.dashTimer > 0 ? 12 : 0));
    pl.wingFlare = damp(pl.wingFlare, pl.grounded ? 0 : 0.72, 7, dt);

    // Interact / collide with physics props!
    const ramPower = pl.dashTimer > 0 ? 1.85 : pl.speed > 2.2 ? 1.0 : 0.55;
    for (const p of this.props) {
      if (p.broken) continue;
      if (pl.pos[1] > p.y + p.sy * 0.5 + 0.15) continue;
      if (pl.pos[1] + pl.height < p.y - p.sy * 0.5 - 0.1) continue;

      const dx = p.x - pl.pos[0];
      const dz = p.z - pl.pos[2];
      const hx = p.sx * 0.5 + pl.radius;
      const hz = p.sz * 0.5 + pl.radius;

      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        if (p.kind === 'glass_pane' || p.kind === 'altar_seal') {
          if (pl.dashTimer > 0 || pl.speed > 3.9 || p.kind === 'altar_seal') {
            this.shatterProp(p, [pl.vel[0] * 0.6, 2.2, pl.vel[2] * 0.6]);
          } else {
            this._pushCircleFromBox(pl.pos, pl.radius, p);
          }
          continue;
        }
        // Dynamic rigid-body impulse!
        const overlapX = hx - Math.abs(dx);
        const overlapZ = hz - Math.abs(dz);
        const nx = overlapX < overlapZ ? (dx >= 0 ? 1 : -1) : 0;
        const nz = overlapX < overlapZ ? 0 : (dz >= 0 ? 1 : -1);
        const imp = (3.8 + pl.speed * 1.4) * ramPower / Math.sqrt(p.mass);
        p.vx += (pl.vel[0] * 0.65 + nx * imp);
        p.vz += (pl.vel[2] * 0.65 + nz * imp);
        if (p.kind === 'domino') {
          // Tip over dramatically!
          p.vrx += (nz || -1) * 5.2 * ramPower;
          p.vrz -= nx * 3.5 * ramPower;
        } else if (p.kind === 'orb') {
          p.vx += nx * imp * 0.8;
          p.vz += nz * imp * 0.8;
        }
        this._markKnocked(p);
        this.cb.onClink?.(Math.min(1, 0.35 + pl.speed * 0.08));
        // Gentle counter push so player feels real tactile mass
        const sep = Math.min(overlapX, overlapZ) * 0.35;
        pl.pos[0] -= nx * sep;
        pl.pos[2] -= nz * sep;
      }
    }
  }

  _stepSeesaw(dt) {
    const ss = this.seesaw;
    let torque = -ss.angle * 2.2 - ss.angVel * 1.5;

    // Weight from player standing on seesaw
    if (Math.abs(this.player.pos[0] - ss.x) < ss.width * 0.6 &&
        Math.abs(this.player.pos[2] - ss.z) < ss.halfLen &&
        Math.abs(this.player.pos[1] - (ss.pivotY + Math.sin(ss.angle) * (this.player.pos[2] - ss.z))) < 0.35) {
      const lever = this.player.pos[2] - ss.z;
      torque += lever * 3.2;
    }
    // Weight from props resting on seesaw
    for (const p of this.props) {
      if (p.broken || p.staticBody) continue;
      if (Math.abs(p.x - ss.x) < ss.width * 0.7 && Math.abs(p.z - ss.z) < ss.halfLen) {
        const yDeck = ss.pivotY + Math.sin(ss.angle) * (p.z - ss.z);
        if (Math.abs((p.y - p.sy * 0.5) - yDeck) < 0.45) {
          torque += (p.z - ss.z) * p.mass * 2.1;
        }
      }
    }
    ss.angVel += torque * dt;
    ss.angle = clamp(ss.angle + ss.angVel * dt, -0.34, 0.34);
  }

  _stepProps(dt) {
    const b = LEVEL_01.bounds;
    for (const p of this.props) {
      if (p.broken || p.staticBody) continue;
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.rz += p.vrz * dt;

      // Domino gravity fall once tilted!
      if (p.kind === 'domino') {
        if (Math.abs(p.rx) > 0.12 && Math.abs(p.rx) < Math.PI * 0.46) {
          p.vrx += Math.sign(p.rx) * 14.5 * dt;
        }
        if (Math.abs(p.rx) >= Math.PI * 0.46) {
          p.rx = Math.sign(p.rx) * Math.PI * 0.46;
          if (!p.tiltTipped) {
            p.tiltTipped = true;
            this.cb.onClink?.(0.9);
            this.shake = Math.max(this.shake, 0.14);
          }
          p.vrx *= -0.18;
          p.vx *= 0.84;
          p.vz *= 0.84;
        }
      }

      // Floor & chancel collision
      const halfH = p.kind === 'domino' && Math.abs(p.rx) > 1.0 ? p.sz * 0.5 : p.sy * 0.5;
      const floorY = this._propFloor(p);
      if (p.y - halfH < floorY) {
        p.y = floorY + halfH;
        if (p.vy < -2.4) this.cb.onClink?.(Math.min(1, -p.vy * 0.1));
        p.vy *= p.kind === 'orb' ? -0.45 : -0.18;
        const drag = p.kind === 'orb' ? 0.985 : 0.86;
        p.vx *= drag;
        p.vz *= drag;
      }

      // Rolling spin for brass bowling orbs
      if (p.kind === 'orb') {
        p.rx += (p.vz / Math.max(0.2, p.radius)) * dt;
        p.rz -= (p.vx / Math.max(0.2, p.radius)) * dt;
      } else {
        p.vrx *= 0.96;
        p.vrz *= 0.94;
      }

      // Wall bounce
      if (p.x - p.sx * 0.5 < b.minX) { p.x = b.minX + p.sx * 0.5; p.vx = Math.abs(p.vx) * 0.55; }
      if (p.x + p.sx * 0.5 > b.maxX) { p.x = b.maxX - p.sx * 0.5; p.vx = -Math.abs(p.vx) * 0.55; }
      if (p.z - p.sz * 0.5 < b.minZ) { p.z = b.minZ + p.sz * 0.5; p.vz = Math.abs(p.vz) * 0.55; }
      if (p.z + p.sz * 0.5 > b.maxZ) { p.z = b.maxZ - p.sz * 0.5; p.vz = -Math.abs(p.vz) * 0.55; }
    }

    // Dynamic prop ↔ prop collisions (domino chain reactions, orbs smashing glass panes!)
    for (let i = 0; i < this.props.length; i++) {
      const a = this.props[i];
      if (a.broken || a.staticBody) continue;
      const spdA = Math.hypot(a.vx, a.vy, a.vz) + Math.abs(a.vrx) * 0.6;
      for (let j = 0; j < this.props.length; j++) {
        if (i === j) continue;
        const bProp = this.props[j];
        if (bProp.broken) continue;

        // Domino tip trigger zone!
        if (a.kind === 'domino' && bProp.kind === 'domino' && Math.abs(a.rx) > 0.42 && Math.abs(bProp.rx) < 0.15) {
          const dz = bProp.z - a.z;
          const dx = bProp.x - a.x;
          if (Math.abs(dx) < 0.75 && Math.abs(dz) < 1.35 && Math.sign(dz) === Math.sign(a.rx)) {
            bProp.vrx += Math.sign(dz) * 5.8;
            this._markKnocked(bProp);
            this.cb.onClink?.(0.75);
          }
        }

        const dx = bProp.x - a.x;
        const dy = bProp.y - a.y;
        const dz = bProp.z - a.z;
        const hx = (a.sx + bProp.sx) * 0.5;
        const hy = (a.sy + bProp.sy) * 0.5;
        const hz = (a.sz + bProp.sz) * 0.5;

        if (Math.abs(dx) < hx && Math.abs(dy) < hy && Math.abs(dz) < hz) {
          if (bProp.kind === 'glass_pane' || bProp.kind === 'altar_seal') {
            if (spdA > 1.8) {
              this.shatterProp(bProp, [a.vx * 0.8, 2.0, a.vz * 0.8]);
              a.vx *= 0.75; a.vz *= 0.75;
            }
            continue;
          }
          if (bProp.staticBody) continue;
          const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
          if (ox < oz) {
            const s = dx >= 0 ? 1 : -1;
            a.x -= s * ox * 0.5;
            bProp.x += s * ox * 0.5;
            const avg = (a.vx + bProp.vx) * 0.5;
            a.vx = avg - s * Math.abs(a.vx - bProp.vx) * 0.35;
            bProp.vx = avg + s * Math.abs(a.vx - bProp.vx) * 0.35;
          } else {
            const s = dz >= 0 ? 1 : -1;
            a.z -= s * oz * 0.5;
            bProp.z += s * oz * 0.5;
            const avg = (a.vz + bProp.vz) * 0.5;
            a.vz = avg - s * Math.abs(a.vz - bProp.vz) * 0.35;
            bProp.vz = avg + s * Math.abs(a.vz - bProp.vz) * 0.35;
            if (bProp.kind === 'domino' && Math.abs(a.vz) > 1.1) {
              bProp.vrx += s * 5.0;
              this._markKnocked(bProp);
            }
          }
        }
      }
    }
  }

  _propFloor(p) {
    let h = 0;
    for (const s of this.solids) {
      if (Math.abs(p.x - s.x) < (p.sx + s.sx) * 0.45 && Math.abs(p.z - s.z) < (p.sz + s.sz) * 0.45) {
        const top = s.y + s.sy * 0.5;
        if (top <= p.y + 0.15 && top > h) h = top;
      }
    }
    const ss = this.seesaw;
    if (Math.abs(p.x - ss.x) < ss.width * 0.55 && Math.abs(p.z - ss.z) < ss.halfLen) {
      const top = ss.pivotY + Math.sin(ss.angle) * (p.z - ss.z) + ss.thick * 0.5;
      if (top <= p.y + 0.25 && top > h) h = top;
    }
    for (const other of this.props) {
      if (other === p || other.broken || other.kind === 'orb' || other.kind === 'glass_pane' || other.kind === 'altar_seal') continue;
      if (Math.abs(p.x - other.x) < (p.sx + other.sx) * 0.4 && Math.abs(p.z - other.z) < (p.sz + other.sz) * 0.4) {
        const top = other.y + other.sy * 0.5;
        if (top <= p.y - p.sy * 0.25 && top > h) h = top;
      }
    }
    return h;
  }

  shatterProp(prop, impulse = [0, 2, -2]) {
    if (prop.broken) return;
    prop.broken = true;
    this.stats.panesShattered += 1;
    this.hitStop = 0.045; // crunchy 1985 action impact frame!
    this.shake = Math.max(this.shake, prop.kind === 'altar_seal' ? 0.85 : 0.42);
    this.cb.onShatter?.(prop.kind === 'altar_seal');

    const count = prop.kind === 'altar_seal' ? 38 : 22;
    const jewelPalette = [
      [0.86, 0.12, 0.2], [0.12, 0.34, 0.88], [0.1, 0.62, 0.32],
      [0.95, 0.68, 0.12], [0.54, 0.16, 0.78], [0.92, 0.88, 0.74],
    ];
    for (let i = 0; i < count; i++) {
      const col = jewelPalette[i % jewelPalette.length];
      this.shards.push({
        x: prop.x + (Math.random() - 0.5) * prop.sx,
        y: prop.y + (Math.random() - 0.5) * prop.sy,
        z: prop.z + (Math.random() - 0.5) * Math.max(0.2, prop.sz),
        vx: impulse[0] + (Math.random() - 0.5) * 8.5,
        vy: Math.max(1.8, impulse[1]) + Math.random() * 5.8,
        vz: impulse[2] + (Math.random() - 0.5) * 8.5,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
        s: 0.14 + Math.random() * 0.24,
        color: col,
        life: 6 + Math.random() * 4,
      });
    }
    this._spawnSparks(prop.x, prop.y, prop.z, 24);
    if (this.shards.length > 180) this.shards.splice(0, this.shards.length - 180);

    if (prop.kind === 'altar_seal' && !this.levelWon) {
      this.levelWon = true;
      this.cb.onLevelComplete?.({
        durationSec: this.runTime,
        panesShattered: this.stats.panesShattered,
        propsKnocked: this.stats.propsKnocked,
        spawnedCount: this.stats.spawnedCount,
      });
    }
  }

  _stepShards(dt) {
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.vy += GRAVITY * 0.9 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;
      sh.rx += sh.vrx * dt;
      sh.ry += sh.vry * dt;
      sh.rz += sh.vrz * dt;
      if (sh.y < 0.06) {
        sh.y = 0.06;
        sh.vy *= -0.42;
        sh.vx *= 0.8;
        sh.vz *= 0.8;
        sh.vrx *= 0.72;
        sh.vry *= 0.72;
        sh.vrz *= 0.72;
      }
      sh.life -= dt;
      if (sh.life <= 0) this.shards.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      sp.vy -= 9 * dt;
      sp.life -= dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }
  }

  _spawnSparks(x, y, z, count) {
    for (let i = 0; i < count; i++) {
      this.sparks.push({
        x, y, z,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 5 + 1,
        vz: (Math.random() - 0.5) * 6,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
      });
    }
  }

  spawnCubeAhead() {
    const p = this.player;
    const fx = p.pos[0] + p.forward[0] * 1.45;
    const fz = p.pos[2] + p.forward[2] * 1.45;
    const prop = this._makeProp({
      kind: 'glass_cube', x: fx, y: Math.max(1.8, p.pos[1] + 1.5), z: fz,
      sx: 0.82, sy: 0.82, sz: 0.82, seed: Math.random() * 20,
    });
    this.props.push(prop);
    this.stats.spawnedCount += 1;
    this.cb.onClink?.(0.6);
  }

  spawnOrbAhead() {
    const p = this.player;
    const fx = p.pos[0] + p.forward[0] * 1.25;
    const fz = p.pos[2] + p.forward[2] * 1.25;
    const prop = this._makeProp({
      kind: 'orb', x: fx, y: Math.max(1.1, p.pos[1] + 0.9), z: fz,
      radius: 0.42, seed: Math.random() * 20,
    });
    prop.vx = p.forward[0] * 9.5;
    prop.vz = p.forward[2] * 9.5;
    this.props.push(prop);
    this.stats.spawnedCount += 1;
    this.cb.onClink?.(0.8);
  }

  triggerShatterPulse() {
    const p = this.player;
    this.shake = Math.max(this.shake, 0.55);
    p.wingFlare = 1.0;
    this.cb.onShatter?.(false);
    this._spawnSparks(p.pos[0], p.pos[1] + 0.4, p.pos[2], 24);
    for (const prop of this.props) {
      if (prop.broken) continue;
      const dx = prop.x - p.pos[0];
      const dz = prop.z - p.pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 3.8) {
        const dir = norm3([dx, 0.45, dz], [0, 1, -1]);
        if (prop.kind === 'glass_pane' || prop.kind === 'altar_seal') {
          this.shatterProp(prop, scale3(dir, 7.5));
        } else {
          const f = (1 - dist / 3.8) * 11;
          prop.vx += dir[0] * f;
          prop.vy += 4.2 * (1 - dist / 4.2);
          prop.vz += dir[2] * f;
          if (prop.kind === 'domino') prop.vrx += (dz >= 0 ? 1 : -1) * 7.5;
          this._markKnocked(prop);
        }
      }
    }
  }

  _markKnocked(p) {
    if (!this.knockedSet.has(p.id)) {
      this.knockedSet.add(p.id);
      this.stats.propsKnocked += 1;
    }
  }

  _pushCircleFromBox(pos, rad, box) {
    const minX = box.x - box.sx * 0.5, maxX = box.x + box.sx * 0.5;
    const minZ = box.z - box.sz * 0.5, maxZ = box.z + box.sz * 0.5;
    const cx = clamp(pos[0], minX, maxX);
    const cz = clamp(pos[2], minZ, maxZ);
    const dx = pos[0] - cx, dz = pos[2] - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < rad * rad) {
      const d = Math.sqrt(d2);
      if (d > 1e-4) {
        pos[0] += (dx / d) * (rad - d);
        pos[2] += (dz / d) * (rad - d);
      } else {
        pos[2] += rad;
      }
    }
  }
}
