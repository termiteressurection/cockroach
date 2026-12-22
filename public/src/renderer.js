// Raw 1985 Stained-Glass Knight WebGL2 Renderer for CARAPACE — Level 01: The Shattered Nave.

import { GLASS_VS, GLASS_FS, SHAFT_VS, SHAFT_FS, SPARK_VS, SPARK_FS } from './shaders.js';
import {
  createPlane, createQuad, createBox, createFacetedSphere,
  createWingBlade, createArmorHood, createGlassShard, createCylinder,
  createBladeAntenna, createReliquarySeal,
} from './geometry.js';
import { m4Mul, m4Perspective, m4LookAt, m4Simple, m4TRS, basisFromUpForward, clamp } from './math.js';
import { LEVEL_01 } from './level1.js';

export class GlassRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL2 required');
    this.gl = gl;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.filmRaw = 0.85;

    this.prog = this._createProg(GLASS_VS, GLASS_FS);
    this.shaftProg = this._createProg(SHAFT_VS, SHAFT_FS);
    this.sparkProg = this._createProg(SPARK_VS, SPARK_FS);

    this.meshes = {
      plane: this._upload(createPlane(1, 1)),
      quad: this._upload(createQuad(1, 1)),
      box: this._upload(createBox(1, 1, 1)),
      sphere: this._upload(createFacetedSphere(0.5, 7, 10)),
      wing: this._upload(createWingBlade()),
      hood: this._upload(createArmorHood()),
      shard: this._upload(createGlassShard()),
      cyl: this._upload(createCylinder(0.5, 0.5, 1, 9)),
      antenna: this._upload(createBladeAntenna()),
      seal: this._upload(createReliquarySeal()),
    };

    // Spark particle buffer
    this.maxSparks = 200;
    this.spPos = new Float32Array(this.maxSparks * 3);
    this.spAlpha = new Float32Array(this.maxSparks);
    this.sparkVao = gl.createVertexArray();
    this.spPosBuf = gl.createBuffer();
    gl.bindVertexArray(this.sparkVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.spAlphaBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spAlphaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spAlpha, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.candleFlat = new Float32Array(8 * 3);
    LEVEL_01.candles.forEach((c, i) => {
      this.candleFlat[i * 3 + 0] = c[0];
      this.candleFlat[i * 3 + 1] = c[1] + c[3] + 0.25;
      this.candleFlat[i * 3 + 2] = c[2];
    });

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    this.resize();
  }

  _createProg(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    gl.attachShader(p, this._compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = gl.getUniformLocation(p, info.name);
      if (info.name.endsWith('[0]')) u[info.name.slice(0, -3)] = u[info.name];
    }
    return { program: p, u };
  }

  _compile(t, s) {
    const gl = this.gl;
    const sh = gl.createShader(t);
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  _upload(d) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const attr = (loc, data, size) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(0, d.positions, 3);
    attr(1, d.normals, 3);
    attr(2, d.uvs, 2);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: d.indices.length };
  }

  resize() {
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * this.pixelRatio));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * this.pixelRatio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  render(sim, camEye, camTarget) {
    const gl = this.gl;
    this.resize();
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const projView = m4Mul(m4Perspective(0.82, aspect, 0.1, 48), m4LookAt(camEye, camTarget, [0, 1, 0]));

    gl.clearColor(0.018, 0.016, 0.028, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog.program);
    const u = this.prog.u;
    gl.uniformMatrix4fv(u.uProjView, false, projView);
    gl.uniform3fv(u.uCamPos, camEye);
    gl.uniform1f(u.uTime, sim.time);
    gl.uniform1f(u.uFilmRaw, this.filmRaw);
    gl.uniform3fv(u.uCandles, this.candleFlat);

    // 1. Cold Wet Nave Flagstones
    this._draw(this.meshes.plane, m4Simple(0, 0, -2.5, 0, 0, 0, 12.2, 1, 19.0), { mode: 0 });
    // Rear Sanctuary Wall & Side Walls
    this._draw(this.meshes.quad, m4Simple(0, 3.8, -11.6, 0, 0, 0, 12.4, 8.2, 1), { mode: 1, seed: 1.0 });
    this._draw(this.meshes.quad, m4Simple(-5.6, 3.8, -2.5, 0, Math.PI * 0.5, 0, 19.0, 8.2, 1), { mode: 1, seed: 2.3 });
    this._draw(this.meshes.quad, m4Simple(5.6, 3.8, -2.5, 0, -Math.PI * 0.5, 0, 19.0, 8.2, 1), { mode: 1, seed: 3.7 });

    // Towering Shattered Rose Window (1985 centerpiece!)
    this._draw(this.meshes.quad, m4Simple(0, 4.35, -11.42, 0, 0, 0, 6.2, 6.2, 1), { mode: 3, seed: 0.4 });
    // Deep stone arch surround framing the rose window
    this._draw(this.meshes.box, m4Simple(-3.4, 3.8, -11.2, 0, 0, 0, 0.9, 8.0, 0.9), { mode: 1, seed: 5.1 });
    this._draw(this.meshes.box, m4Simple(3.4, 3.8, -11.2, 0, 0, 0, 0.9, 8.0, 0.9), { mode: 1, seed: 5.9 });

    // Solid Cathedral Architecture (chancel steps, pillars, altar base)
    for (const s of sim.solids) {
      this._draw(this.meshes.box, m4Simple(s.x, s.y, s.z, 0, 0, 0, s.sx, s.sy, s.sz), {
        mode: 1, seed: s.x + s.z,
      });
      if (s.kind === 'pillar') {
        // Gothic stone base plinth & capital
        this._draw(this.meshes.box, m4Simple(s.x, 0.32, s.z, 0, 0, 0, 1.18, 0.64, 1.18), { mode: 1, seed: s.x });
      }
    }

    // Physical Seesaw Fulcrum + Oak Plank
    const ss = sim.seesaw;
    this._draw(this.meshes.cyl, m4Simple(ss.x, 0.17, ss.z, 0, 0, Math.PI * 0.5, 0.34, ss.width + 0.25, 0.34), {
      mode: 7, color: [0.34, 0.27, 0.16], colorB: [0.68, 0.52, 0.24],
    });
    this._draw(this.meshes.box, m4Simple(ss.x, ss.pivotY, ss.z, -ss.angle, 0, 0, ss.width, ss.thick, ss.halfLen * 2), {
      mode: 4, color: [0.16, 0.095, 0.06], colorB: [0.32, 0.19, 0.11], seed: 2.2,
    });

    // Flickering church wax taper candles
    for (let i = 0; i < LEVEL_01.candles.length; i++) {
      const [cx, cy, cz, ch] = LEVEL_01.candles[i];
      // Brass stand plate
      this._draw(this.meshes.cyl, m4Simple(cx, cy + 0.05, cz, 0, 0, 0, 0.44, 0.1, 0.44), {
        mode: 7, color: [0.46, 0.34, 0.16], colorB: [0.82, 0.62, 0.26],
      });
      this._draw(this.meshes.cyl, m4Simple(cx, cy + ch * 0.5, cz, 0, 0, 0, 0.18, ch, 0.18), {
        mode: 4, color: [0.76, 0.68, 0.52], colorB: [0.9, 0.82, 0.66], seed: i,
      });
      const flick = 0.9 + 0.2 * Math.sin(sim.time * 16 + i * 2.3);
      this._draw(this.meshes.sphere, m4Simple(cx, cy + ch + 0.16, cz, 0, 0, 0, 0.12 * flick, 0.26 * flick, 0.12 * flick), {
        mode: 5, seed: i,
      });
    }

    // Dynamic Sandbox Physics Props!
    for (const p of sim.props) {
      if (p.broken) continue;
      if (p.kind === 'glass_pane') {
        this._draw(this.meshes.box, m4Simple(p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz), {
          mode: 2, seed: p.seed, backlight: 0.72, opacity: 0.92,
        });
        // Heavy hammered lead outer frame framing the fragile pane
        this._draw(this.meshes.box, m4Simple(p.x, p.y + p.sy * 0.5, p.z, 0, 0, 0, p.sx + 0.1, 0.08, p.sz + 0.06), {
          mode: 7, color: [0.07, 0.07, 0.085], colorB: [0.16, 0.16, 0.2],
        });
      } else if (p.kind === 'glass_cube' || p.kind === 'domino') {
        this._draw(this.meshes.box, m4Simple(p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz), {
          mode: 2, seed: p.seed, backlight: p.kind === 'domino' ? 0.42 : 0.54,
        });
      } else if (p.kind === 'orb') {
        this._draw(this.meshes.sphere, m4Simple(p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz), {
          mode: 2, seed: p.seed, backlight: 0.58,
        });
      } else if (p.kind === 'pew') {
        this._draw(this.meshes.box, m4Simple(p.x, p.y, p.z, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz), {
          mode: 4, color: [0.15, 0.085, 0.055], colorB: [0.28, 0.16, 0.095], seed: p.seed,
        });
      } else if (p.kind === 'altar_seal') {
        this._draw(this.meshes.seal, m4Simple(p.x, p.y + Math.sin(sim.time * 2.2) * 0.14, p.z, 0.2, sim.time * 1.1, 0.15, 1.18, 1.18, 1.18), {
          mode: 2, seed: p.seed, backlight: 1.25,
        });
      }
    }

    // Physical Shattered Glass Shards tumbling across the flagstones!
    for (const sh of sim.shards) {
      this._draw(this.meshes.shard, m4Simple(sh.x, sh.y, sh.z, sh.rx, sh.ry, sh.rz, sh.s, sh.s, sh.s), {
        mode: 6, color: sh.color,
      });
    }

    // THE HERO: RAW 1985 STAINED-GLASS KNIGHT COCKROACH!
    this._drawGlassKnightRoach(sim.player, sim.time);

    // Volumetric Moonlight / Stained-Glass Cathedral Shafts
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.shaftProg.program);
    gl.uniformMatrix4fv(this.shaftProg.u.uProjView, false, projView);
    gl.bindVertexArray(this.meshes.quad.vao);
    const shafts = [
      { m: m4Simple(-1.1, 2.5, -5.8, -0.52, 0.18, -0.1, 2.4, 9.2, 1), col: [0.85, 0.16, 0.28], op: 0.11 },
      { m: m4Simple(0.0, 2.6, -5.2, -0.48, 0.0, 0.0, 2.9, 9.8, 1), col: [0.95, 0.68, 0.18], op: 0.10 },
      { m: m4Simple(1.2, 2.5, -5.8, -0.52, -0.18, 0.1, 2.4, 9.2, 1), col: [0.18, 0.42, 0.96], op: 0.12 },
    ];
    for (const s of shafts) {
      gl.uniformMatrix4fv(this.shaftProg.u.uModel, false, s.m);
      gl.uniform3fv(this.shaftProg.u.uColor, s.col);
      gl.uniform1f(this.shaftProg.u.uOpacity, s.op);
      gl.drawElements(gl.TRIANGLES, this.meshes.quad.count, gl.UNSIGNED_SHORT, 0);
    }

    // Sparks
    const spCount = Math.min(this.maxSparks, sim.sparks.length);
    if (spCount > 0) {
      for (let i = 0; i < spCount; i++) {
        const sp = sim.sparks[i];
        this.spPos[i * 3 + 0] = sp.x;
        this.spPos[i * 3 + 1] = sp.y;
        this.spPos[i * 3 + 2] = sp.z;
        this.spAlpha[i] = clamp(sp.life / sp.maxLife, 0, 1);
      }
      gl.useProgram(this.sparkProg.program);
      gl.uniformMatrix4fv(this.sparkProg.u.uProjView, false, projView);
      gl.uniform1f(this.sparkProg.u.uPixelRatio, this.pixelRatio);
      gl.bindVertexArray(this.sparkVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spPosBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spPos.subarray(0, spCount * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spAlphaBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spAlpha.subarray(0, spCount));
      gl.drawArrays(gl.POINTS, 0, spCount);
      gl.bindVertexArray(null);
    }

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  }

  _drawGlassKnightRoach(pl, t) {
    const basis = basisFromUpForward([0, 1, 0], pl.forward);
    const rootPos = [pl.pos[0], pl.pos[1] + 0.25 + Math.sin(t * 4.2) * 0.012, pl.pos[2]];
    const entityMat = m4TRS(rootPos, basis, [1.18, 1.18, 1.18]);
    const local = (tx, ty, tz, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
      m4Mul(entityMat, m4Simple(tx, ty, tz, rx, ry, rz, sx, sy, sz));

    const flare = pl.wingFlare || 0;
    // Jagged leaded Stained-Glass Knight WING BLADES (unfold when jumping/dashing!)
    this._draw(this.meshes.wing, local(-0.04, 0.08, -0.02, -0.08 - flare * 0.28, -0.14 - flare * 0.62, 0.08 + flare * 0.24, -1.05, 1.0, 1.25), {
      mode: 2, seed: 2.1, backlight: 0.92,
    });
    this._draw(this.meshes.wing, local(0.04, 0.08, -0.02, -0.08 - flare * 0.28, 0.14 + flare * 0.62, -0.08 - flare * 0.24, 1.05, 1.0, 1.25), {
      mode: 2, seed: 4.8, backlight: 0.92,
    });

    // Armored faceted stained-glass thorax & cowl hood!
    this._draw(this.meshes.hood, local(0, 0.04, 0.24, 0.08, 0, 0, 0.92, 0.96, 1.05), {
      mode: 2, seed: 6.4, backlight: 0.85,
    });
    this._draw(this.meshes.box, local(0, -0.02, -0.12, 0.06, 0, 0, 0.34, 0.14, 0.56), {
      mode: 7, color: [0.07, 0.07, 0.09], colorB: [0.22, 0.22, 0.28],
    });
    // Angular knight helm head + blazing amber lantern eyes
    this._draw(this.meshes.box, local(0, 0.02, 0.44, 0.26, 0, 0, 0.2, 0.16, 0.22), {
      mode: 7, color: [0.05, 0.05, 0.07], colorB: [0.2, 0.2, 0.25],
    });
    this._draw(this.meshes.box, local(-0.08, 0.06, 0.5, 0, 0, 0, 0.065, 0.065, 0.065), {
      mode: 5, seed: 1,
    });
    this._draw(this.meshes.box, local(0.08, 0.06, 0.5, 0, 0, 0, 0.065, 0.065, 0.065), {
      mode: 5, seed: 2,
    });

    // Sweeping razor-blade stained-glass antennae
    const sway = Math.sin(t * 3.1) * 0.12;
    this._draw(this.meshes.antenna, local(0.06, 0.08, 0.48, -0.14, 0.22 + sway, -0.1, 0.9, 0.9, 0.9), {
      mode: 7, color: [0.16, 0.14, 0.12], colorB: [0.78, 0.58, 0.22],
    });
    this._draw(this.meshes.antenna, local(-0.06, 0.08, 0.48, -0.14, -0.22 - sway, 0.1, -0.9, 0.9, 0.9), {
      mode: 7, color: [0.16, 0.14, 0.12], colorB: [0.78, 0.58, 0.22],
    });

    // 6 Articulated Hammered-Lead Armored Legs (alternating tripod gait!)
    const legs = [
      { side: -1, z: 0.18, sweep: 0.42, ph: 0 },
      { side: 1, z: 0.18, sweep: 0.42, ph: Math.PI },
      { side: -1, z: -0.02, sweep: 0.0, ph: Math.PI },
      { side: 1, z: -0.02, sweep: 0.0, ph: 0 },
      { side: -1, z: -0.22, sweep: -0.42, ph: 0 },
      { side: 1, z: -0.22, sweep: -0.42, ph: Math.PI },
    ];
    const amp = Math.min(1, pl.speed * 0.35);
    for (const lg of legs) {
      const sw = Math.sin(pl.walkPhase + lg.ph) * 0.36 * amp;
      const lf = Math.max(0, Math.cos(pl.walkPhase + lg.ph)) * 0.22 * amp;
      this._draw(this.meshes.box, local(lg.side * 0.2, -0.03 + lf * 0.08, lg.z + sw * 0.08, 0.08, lg.side * lg.sweep, lg.side * (1.12 - lf * 0.5), 0.04, 0.28, 0.045), {
        mode: 7, color: [0.06, 0.06, 0.08], colorB: [0.25, 0.24, 0.29],
      });
      this._draw(this.meshes.box, local(lg.side * 0.34, -0.14 + lf * 0.08, lg.z + sw * 0.14, -0.06, lg.side * lg.sweep, lg.side * 0.28, 0.03, 0.26, 0.035), {
        mode: 2, seed: lg.z * 7 + lg.side, backlight: 0.45,
      });
    }
  }

  _draw(mesh, modelMat, opts = {}) {
    const gl = this.gl;
    const u = this.prog.u;
    const normalMat = new Float32Array([
      modelMat[0], modelMat[1], modelMat[2],
      modelMat[4], modelMat[5], modelMat[6],
      modelMat[8], modelMat[9], modelMat[10],
    ]);
    for (let c = 0; c < 3; c++) {
      const l = Math.hypot(normalMat[c * 3], normalMat[c * 3 + 1], normalMat[c * 3 + 2]) || 1;
      normalMat[c * 3] /= l; normalMat[c * 3 + 1] /= l; normalMat[c * 3 + 2] /= l;
    }
    gl.uniformMatrix4fv(u.uModel, false, modelMat);
    gl.uniformMatrix3fv(u.uNormalMat, false, normalMat);
    gl.uniform1f(u.uMode, opts.mode ?? 0);
    gl.uniform3fv(u.uColor, opts.color ?? [0.5, 0.5, 0.5]);
    gl.uniform3fv(u.uColorB, opts.colorB ?? opts.color ?? [0.6, 0.6, 0.6]);
    gl.uniform1f(u.uSeed, opts.seed ?? 0);
    gl.uniform1f(u.uOpacity, clamp(opts.opacity ?? 1.0, 0, 1));
    gl.uniform1f(u.uBacklight, opts.backlight ?? 0.5);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}
