// Custom WebGL2 rendering engine for CARAPACE.
// Draws the cathedral diorama, iridescent articulated cockroaches, aurora scent ribbons,
// volumetric window light shafts, rain/firefly dust motes, and wet tile ripples.

import {
  SURFACE_VS, SURFACE_FS,
  RIBBON_VS, RIBBON_FS,
  SHAFT_VS, SHAFT_FS,
  PARTICLE_VS, PARTICLE_FS,
} from './shaders.js';
import {
  createPlane, createVerticalQuad, createBox, createSphere,
  createCylinder, createBottleCap, createFernFrond, createPuddle,
  createOctaCrystal, createAntennaCurve, buildRibbonData,
} from './geometry.js';
import {
  m4Mul, m4Perspective, m4LookAt, m4TRS, m4Simple,
  hexToRgb, hslToRgb, basisFromUpForward, add3, scale3, lerp, clamp,
} from './math.js';
import { getRoomLayout } from './world.js';

export class CarapaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) {
      throw new Error('WebGL2 is required to run CARAPACE Engine.');
    }
    this.gl = gl;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.surfaceProg = this._createProgram(SURFACE_VS, SURFACE_FS);
    this.ribbonProg = this._createProgram(RIBBON_VS, RIBBON_FS);
    this.shaftProg = this._createProgram(SHAFT_VS, SHAFT_FS);
    this.particleProg = this._createProgram(PARTICLE_VS, PARTICLE_FS);

    this.meshes = {
      floor: this._uploadMesh(createPlane(9.4, 9.0, 2, 2)),
      wallBack: this._uploadMesh(createVerticalQuad(9.6, 4.4)),
      wallSide: this._uploadMesh(createVerticalQuad(9.2, 4.4)),
      quad: this._uploadMesh(createVerticalQuad(1, 1)),
      plane: this._uploadMesh(createPlane(1, 1, 1, 1)),
      box: this._uploadMesh(createBox(1, 1, 1)),
      sphere: this._uploadMesh(createSphere(0.5, 16, 22, 1, 1, 1)),
      elytra: this._uploadMesh(createSphere(0.5, 14, 18, 0.56, 0.25, 1.05)),
      pronotum: this._uploadMesh(createSphere(0.5, 12, 16, 0.55, 0.22, 0.66)),
      cyl: this._uploadMesh(createCylinder(0.5, 0.5, 1, 16, false)),
      pot: this._uploadMesh(createCylinder(0.46, 0.34, 0.56, 18, false)),
      cap: this._uploadMesh(createBottleCap(0.76, 0.24, 22)),
      frond: this._uploadMesh(createFernFrond()),
      puddle: this._uploadMesh(createPuddle(30)),
      crystal: this._uploadMesh(createOctaCrystal()),
      antenna: this._uploadMesh(createAntennaCurve(0.62, 0.16, 0.22, 12)),
    };

    // Dynamic ribbon GPU buffers
    this.ribbonVao = gl.createVertexArray();
    this.ribbonPosBuf = gl.createBuffer();
    this.ribbonUvBuf = gl.createBuffer();
    this.ribbonIdxBuf = gl.createBuffer();
    gl.bindVertexArray(this.ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonPosBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonUvBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ribbonIdxBuf);
    gl.bindVertexArray(null);

    // Dynamic particle GPU buffers
    this.maxParticles = 320;
    this.pPos = new Float32Array(this.maxParticles * 3);
    this.pCol = new Float32Array(this.maxParticles * 3);
    this.pSize = new Float32Array(this.maxParticles);
    this.pAlpha = new Float32Array(this.maxParticles);
    this.particleVao = gl.createVertexArray();
    this.pPosBuf = this._dynAttr(0, 3, this.pPos);
    this.pColBuf = this._dynAttr(1, 3, this.pCol);
    this.pSizeBuf = this._dynAttr(2, 1, this.pSize);
    this.pAlphaBuf = this._dynAttr(3, 1, this.pAlpha);
    gl.bindVertexArray(null);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);

    this.resize();
    this.projView = m4Perspective(0.84, 16 / 9, 0.1, 40);
    this.ripplesFlat = new Float32Array(6 * 4);
  }

  _dynAttr(loc, size, arr) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return buf;
  }

  _createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = this._compile(gl.VERTEX_SHADER, vsSrc);
    const fs = this._compile(gl.FRAGMENT_SHADER, fsSrc);
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Shader link failed: ' + gl.getProgramInfoLog(p));
    }
    const uniforms = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(p, i);
      uniforms[info.name] = gl.getUniformLocation(p, info.name);
      if (info.name.endsWith('[0]')) {
        uniforms[info.name.slice(0, -3)] = uniforms[info.name];
      }
    }
    return { program: p, u: uniforms };
  }

  _compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(s) + '\n' + src.slice(0, 200));
    }
    return s;
  }

  _uploadMesh(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const pBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const iBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: data.indices.length };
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

  render(sim, roomMeta, camEye, camTarget) {
    const gl = this.gl;
    this.resize();
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = m4Perspective(0.84, aspect, 0.08, 42);
    const view = m4LookAt(camEye, camTarget, [0, 1, 0]);
    this.projView = m4Mul(proj, view);

    const colors = roomMeta.colors;
    const layout = getRoomLayout(roomMeta.id);
    const worldTime = sim.worldTime;
    const vision = sim.visionBlend;
    const t = sim.time;

    // Day/night sky mood blend driven by backend world_time + weather selector
    const daylight = 0.5 + 0.5 * Math.sin(worldTime * Math.PI * 2 - 0.8);
    const isNeon = roomMeta.weather === 'neon';
    const isGolden = roomMeta.weather === 'golden';
    const sunStrength = isNeon ? 0.25 : isGolden ? 1.15 : lerp(0.32, 1.0, daylight);

    const tileA = hexToRgb(colors.tileA);
    const tileB = hexToRgb(colors.tileB);
    const tileWarm = hexToRgb(colors.tileWarm);
    const neonA = hexToRgb(colors.neonA);
    const neonB = hexToRgb(colors.neonB);
    const sunCol = scale3(hexToRgb(colors.sun), sunStrength);
    const fogBase = hexToRgb(colors.fog);
    const fog = isNeon ? [0.09, 0.1, 0.22] : isGolden ? [0.22, 0.19, 0.16] : fogBase.map((v) => v * lerp(0.65, 1.08, daylight));
    const ambient = isNeon
      ? [0.22, 0.23, 0.36]
      : [lerp(0.18, 0.36, daylight), lerp(0.20, 0.36, daylight), lerp(0.26, 0.38, daylight)];

    gl.clearColor(fog[0] * (1 - vision * 0.55), fog[1] * (1 - vision * 0.5), fog[2] * (1 - vision * 0.25), 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Pack ripples into uniform array
    this.ripplesFlat.fill(0);
    for (let i = 0; i < Math.min(6, sim.ripples.length); i++) {
      const rp = sim.ripples[i];
      this.ripplesFlat[i * 4 + 0] = rp.x;
      this.ripplesFlat[i * 4 + 1] = rp.z;
      this.ripplesFlat[i * 4 + 2] = rp.startTime;
      this.ripplesFlat[i * 4 + 3] = rp.kind;
    }

    // --- 1. OPAQUE / SURFACE PASS ---
    gl.useProgram(this.surfaceProg.program);
    const u = this.surfaceProg.u;
    gl.uniformMatrix4fv(u.uProjView, false, this.projView);
    gl.uniform3fv(u.uCamPos, camEye);
    gl.uniform1f(u.uTime, t);
    gl.uniform1f(u.uVision, vision);
    gl.uniform3fv(u.uSunDir, [-0.35, 0.72, -0.58]);
    gl.uniform3fv(u.uSunColor, sunCol);
    gl.uniform3fv(u.uNeonA, neonA);
    gl.uniform3fv(u.uNeonB, neonB);
    gl.uniform3fv(u.uAmbient, ambient);
    gl.uniform3fv(u.uFogColor, fog);
    gl.uniform3fv(u.uNestPos, layout.nestPos);
    gl.uniform1f(u.uThreatActive, sim.threat.active);
    gl.uniform1f(u.uThreatX, sim.threat.x);
    gl.uniform4fv(u.uRipples, this.ripplesFlat);

    // Cathedral floor
    this._drawMesh(this.meshes.floor, m4Simple(0, 0, -0.1, 0, 0, 0, 1, 1, 1), {
      mode: 1, color: tileA, colorB: tileB, emissive: tileWarm, rough: 0.2, metal: 0.12,
    });

    // Back tiled cathedral wall (climbable!)
    this._drawMesh(this.meshes.wallBack, m4Simple(0, 2.2, -4.45, 0, 0, 0, 1, 1, 1), {
      mode: 2, color: scale3(tileA, 0.92), colorB: scale3(tileB, 1.05), rough: 0.28, metal: 0.08,
    });
    // Left tiled wall
    this._drawMesh(this.meshes.wallSide, m4Simple(-4.65, 2.2, -0.1, 0, Math.PI * 0.5, 0, 1, 1, 1), {
      mode: 2, color: scale3(tileA, 0.85), colorB: scale3(tileB, 0.96), rough: 0.28, metal: 0.08,
    });
    // Right tiled wall
    this._drawMesh(this.meshes.wallSide, m4Simple(4.65, 2.2, -0.1, 0, -Math.PI * 0.5, 0, 1, 1, 1), {
      mode: 2, color: scale3(tileA, 0.82), colorB: scale3(tileWarm, 0.72), rough: 0.3, metal: 0.08,
    });

    // Baseboard trim
    const woodA = roomMeta.id === 'alley' ? [0.2, 0.15, 0.26] : roomMeta.id === 'conservatory' ? [0.28, 0.22, 0.14] : [0.34, 0.20, 0.12];
    const woodB = roomMeta.id === 'alley' ? [0.32, 0.22, 0.38] : [0.46, 0.29, 0.18];
    this._drawMesh(this.meshes.box, m4Simple(0, 0.16, -4.40, 0, 0, 0, 9.4, 0.32, 0.12), {
      mode: 0, color: woodA, colorB: woodB, rough: 0.55,
    });
    this._drawMesh(this.meshes.box, m4Simple(-4.60, 0.16, -0.1, 0, 0, 0, 0.12, 0.32, 9.0), {
      mode: 0, color: woodA, colorB: woodB, rough: 0.55,
    });
    this._drawMesh(this.meshes.box, m4Simple(4.60, 0.16, -0.1, 0, 0, 0, 0.12, 0.32, 9.0), {
      mode: 0, color: woodA, colorB: woodB, rough: 0.55,
    });

    // Rain-streaked gothic window in back wall
    const wx = layout.windowCenter;
    this._drawMesh(this.meshes.quad, m4Simple(wx, 2.55, -4.38, 0, 0, 0, 3.1, 2.55, 1), {
      mode: 5, color: [1, 1, 1], colorB: [1, 1, 1],
    });
    // Window frame & mullions
    const frameCol = [0.16, 0.11, 0.08];
    this._drawMesh(this.meshes.box, m4Simple(wx, 1.24, -4.34, 0, 0, 0, 3.35, 0.16, 0.22), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx, 3.84, -4.34, 0, 0, 0, 3.35, 0.16, 0.22), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx - 1.58, 2.55, -4.34, 0, 0, 0, 0.16, 2.75, 0.22), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx + 1.58, 2.55, -4.34, 0, 0, 0, 0.16, 2.75, 0.22), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx, 2.55, -4.35, 0, 0, 0, 0.08, 2.55, 0.1), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx - 0.55, 2.55, -4.35, 0, 0, 0, 0.06, 2.55, 0.08), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx + 0.55, 2.55, -4.35, 0, 0, 0, 0.06, 2.55, 0.08), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx, 2.15, -4.35, 0, 0, 0, 3.1, 0.07, 0.08), { color: frameCol, colorB: woodB, rough: 0.45 });
    this._drawMesh(this.meshes.box, m4Simple(wx, 3.05, -4.35, 0, 0, 0, 3.1, 0.07, 0.08), { color: frameCol, colorB: woodB, rough: 0.45 });

    // Glowing Stray-style neon strips flanking the wall
    this._drawMesh(this.meshes.box, m4Simple(-3.9, 2.4, -4.32, 0, 0, 0, 0.14, 1.85, 0.12), {
      mode: 8, color: neonA, emissive: neonA, rough: 0.1,
    });
    this._drawMesh(this.meshes.box, m4Simple(3.9, 2.3, -4.32, 0, 0, 0, 0.14, 1.6, 0.12), {
      mode: 8, color: neonB, emissive: neonB, rough: 0.1,
    });

    // Brass cathedral pipes climbing the back wall
    for (const px of layout.pipes) {
      this._drawMesh(this.meshes.cyl, m4Simple(px, 2.0, -4.18, 0, 0, 0, 0.16, 4.1, 0.16), {
        color: [0.76, 0.56, 0.25], colorB: [0.95, 0.78, 0.42], metal: 0.85, rough: 0.24,
      });
      this._drawMesh(this.meshes.cyl, m4Simple(px, 0.45, -4.18, 0, 0, 0, 0.22, 0.09, 0.22), {
        color: [0.58, 0.41, 0.18], colorB: [0.85, 0.65, 0.3], metal: 0.88, rough: 0.22,
      });
      this._drawMesh(this.meshes.cyl, m4Simple(px, 2.35, -4.18, 0, 0, 0, 0.22, 0.09, 0.22), {
        color: [0.58, 0.41, 0.18], colorB: [0.85, 0.65, 0.3], metal: 0.88, rough: 0.22,
      });
    }

    // Towering wooden table / counter (Stray miniature cathedral scale!)
    const tx = layout.tablePos[0], tz = layout.tablePos[2];
    const legOffsets = [[-0.95, -0.75], [0.95, -0.75], [-0.95, 0.75], [0.95, 0.75]];
    for (const [ox, oz] of legOffsets) {
      this._drawMesh(this.meshes.box, m4Simple(tx + ox, 1.15, tz + oz, 0, 0, 0, 0.24, 2.3, 0.24), {
        color: woodA, colorB: woodB, rough: 0.52,
      });
    }
    this._drawMesh(this.meshes.box, m4Simple(tx, 2.38, tz, 0, 0, 0, 2.6, 0.22, 2.1), {
      color: scale3(woodA, 1.12), colorB: woodB, rough: 0.42,
    });
    // Giant ceramic teacup silhouette atop table
    this._drawMesh(this.meshes.pot, m4Simple(tx + 0.4, 2.76, tz + 0.1, 0, 0, 0, 0.9, 0.9, 0.9), {
      color: [0.86, 0.82, 0.74], colorB: [0.96, 0.92, 0.84], rough: 0.22,
    });

    // Honey / Rain mirror puddles
    const puddleCol = roomMeta.id === 'alley' ? [0.22, 0.16, 0.42] : roomMeta.id === 'conservatory' ? [0.2, 0.56, 0.46] : [0.85, 0.50, 0.08];
    const puddleB = roomMeta.id === 'alley' ? [0.85, 0.34, 0.96] : roomMeta.id === 'conservatory' ? [0.55, 1.0, 0.82] : [1.0, 0.84, 0.32];
    for (const pd of layout.puddles) {
      this._drawMesh(this.meshes.puddle, m4Simple(pd.x, 0.015, pd.z, 0, pd.rot, 0, pd.rx, 1, pd.rz), {
        mode: 4, color: puddleCol, colorB: puddleB, opacity: 0.9,
      });
    }

    // Lush swaying Potted Ferns (safe shelter spots!)
    for (let i = 0; i < layout.ferns.length; i++) {
      const f = layout.ferns[i];
      const s = f.scale;
      this._drawMesh(this.meshes.pot, m4Simple(f.pos[0], 0.28 * s, f.pos[2], 0, 0, 0, s, s, s), {
        color: [0.68, 0.33, 0.22], colorB: [0.82, 0.45, 0.28], rough: 0.68,
      });
      // Soil top
      this._drawMesh(this.meshes.cyl, m4Simple(f.pos[0], 0.55 * s, f.pos[2], 0, 0, 0, 0.84 * s, 0.06, 0.84 * s), {
        color: [0.16, 0.11, 0.07], colorB: [0.24, 0.16, 0.1], rough: 0.95,
      });
      const frondCount = 9;
      for (let k = 0; k < frondCount; k++) {
        const ang = (k / frondCount) * Math.PI * 2 + i * 0.7;
        const sway = Math.sin(t * 1.4 + k * 0.8 + i) * 0.06;
        this._drawMesh(
          this.meshes.frond,
          m4Simple(f.pos[0], 0.56 * s, f.pos[2], -0.45 - (k % 2) * 0.22 + sway, ang, 0, s, s, s),
          { color: [0.14, 0.56, 0.28], colorB: [0.42, 0.84, 0.36], rough: 0.52 }
        );
      }
    }

    // --- COZY BOTTLE-CAP NEST (Stray-meets-miniature-home!) ---
    this._drawNest(layout.nestPos, sim.nestItems, t, roomMeta);

    // --- PERMANENT SCENT GLYPHS ---
    for (const g of sim.glyphs) {
      const basis = basisFromUpForward([g.nx, g.ny, g.nz], [0, 0, 1]);
      const p = add3([g.x, g.y, g.z], scale3(basis.up, 0.025));
      const m = m4TRS(p, basis, [0.48, 0.48, 0.48]);
      // Rotate plane so its Y matches glyph normal
      this._drawMesh(this.meshes.plane, m, {
        mode: 6, color: hexToRgb(g.color), opacity: 0.88, pattern: g.kind === 'food' ? 3 : g.kind === 'home' ? 2 : 5,
        depthWrite: false,
      });
    }

    // --- COLLECTIBLE CRUMBS, HONEY & TREASURES ---
    for (const node of sim.nodes) {
      if (!node.active) continue;
      const bob = Math.sin(t * 2.4 + node.id * 1.1) * 0.07;
      const col = hexToRgb(node.color);
      if (node.kind === 'crumb') {
        this._drawMesh(this.meshes.sphere, m4Simple(node.x, 0.22 + bob, node.z, t * 0.4, t * 0.6, 0, 0.28, 0.22, 0.26), {
          mode: 8, color: col, emissive: col, pattern: node.id,
        });
      } else if (node.kind === 'honey') {
        this._drawMesh(this.meshes.sphere, m4Simple(node.x, 0.2 + bob * 0.7, node.z, 0, 0, 0, 0.26, 0.32, 0.26), {
          mode: 8, color: col, emissive: scale3(col, 0.9), opacity: 0.92, pattern: node.id,
        });
      } else {
        this._drawMesh(this.meshes.crystal, m4Simple(node.x, 0.34 + bob, node.z, 0.35, t * 1.3 + node.id, 0.2, 0.36, 0.36, 0.36), {
          mode: 8, color: col, emissive: scale3(col, 1.0), pattern: node.id,
        });
      }
      // Subtle luminous floor ring halo beneath active item
      this._drawMesh(this.meshes.plane, m4Simple(node.x, 0.03, node.z, 0, 0, 0, node.kind === 'treasure' ? 0.68 : 0.48, 1, node.kind === 'treasure' ? 0.68 : 0.48), {
        mode: 6, color: col, opacity: 0.6 + 0.35 * vision, pattern: 0, depthWrite: false,
      });
    }

    // --- PLAYER HERO ROACH ---
    this._drawRoach(sim.player, sim.player.shell, t, 1.0);

    // --- AI COLONY MATES ---
    for (const mate of sim.mates) {
      this._drawRoach(mate, mate.shell, t + mate.phaseOffset, 0.78);
    }

    // --- REMOTE MULTIPLAYER PEERS (LIVE WEBSOCKET!) ---
    for (const peer of sim.peers.values()) {
      this._drawRoach(peer, {
        huePrimary: peer.huePrimary,
        hueShift: peer.hueShift,
        glowIntensity: peer.glowIntensity,
      }, t + 1.3, 0.92);
    }

    // --- 2. TRANSLUCENT AURORA SCENT RIBBONS ---
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.ribbonProg.program);
    gl.uniformMatrix4fv(this.ribbonProg.u.uProjView, false, this.projView);
    gl.uniform1f(this.ribbonProg.u.uTime, t);
    gl.uniform1f(this.ribbonProg.u.uVision, vision);

    // Draw guiding aurora ribbons from player antennae to nearest collectible + cozy nest!
    const nearest = sim.getNearestActiveNode();
    if (nearest) {
      this._drawAuroraRibbon(
        add3(sim.player.pos, scale3(sim.player.normal, 0.28)),
        [nearest.x, 0.36, nearest.z],
        [1.0, 0.82, 0.38],
        neonA,
        0.22,
        0.78,
        t
      );
    }
    if (sim.player.carrying) {
      this._drawAuroraRibbon(
        add3(sim.player.pos, scale3(sim.player.normal, 0.3)),
        [layout.nestPos[0], 0.5, layout.nestPos[2]],
        [1.0, 0.82, 0.34],
        [1.0, 0.48, 0.78],
        0.25,
        0.92,
        t + 1.2
      );
    }
    // Always curl a majestic northern-lights ribbon from the nest up toward the cathedral window!
    this._drawAuroraRibbon(
      [layout.nestPos[0], 0.36, layout.nestPos[2] + 0.35],
      [wx + 0.25, 1.95, -3.55],
      [1.0, 0.78, 0.38],
      neonA,
      0.28,
      0.52 + 0.36 * vision,
      t * 0.85
    );
    this._drawAuroraRibbon(
      [sim.player.pos[0], 0.26, sim.player.pos[2]],
      [layout.nestPos[0], 0.42, layout.nestPos[2] + 0.4],
      neonB,
      [0.86, 0.58, 1.0],
      0.16,
      0.34 + 0.45 * vision,
      t * 0.7 + 2.4
    );

    // --- 3. VOLUMETRIC WINDOW LIGHT SHAFTS ---
    gl.useProgram(this.shaftProg.program);
    gl.uniformMatrix4fv(this.shaftProg.u.uProjView, false, this.projView);
    gl.uniform1f(this.shaftProg.u.uTime, t);
    gl.uniform3fv(this.shaftProg.u.uColor, isNeon ? neonA : sunCol);
    gl.uniform1f(this.shaftProg.u.uOpacity, (isNeon ? 0.13 : 0.22) * (1.0 - vision * 0.52));
    gl.bindVertexArray(this.meshes.quad.vao);
    const shaftTransforms = [
      m4Simple(wx - 0.65, 1.65, -2.15, -0.58, 0.28, -0.22, 1.95, 5.2, 1),
      m4Simple(wx + 0.35, 1.55, -1.85, -0.54, 0.12, -0.18, 2.25, 5.4, 1),
      m4Simple(wx + 0.15, 1.45, -1.45, -0.62, -0.35, 0.24, 1.75, 4.8, 1),
    ];
    for (const sm of shaftTransforms) {
      gl.uniformMatrix4fv(this.shaftProg.u.uModel, false, sm);
      gl.drawElements(gl.TRIANGLES, this.meshes.quad.count, gl.UNSIGNED_SHORT, 0);
    }

    // --- 4. FLOATING GOLDEN DUST, RAIN & BURST SPARKLES ---
    this._drawParticles(sim);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  }

  _drawNest(nestPos, nestItems, t, roomMeta) {
    const [nx, , nz] = nestPos;
    // Plush moss mound
    this._drawMesh(this.meshes.sphere, m4Simple(nx, 0.08, nz, 0, 0, 0, 1.55, 0.62, 1.38), {
      color: [0.15, 0.48, 0.24], colorB: [0.36, 0.72, 0.32], rough: 0.92,
    });
    // Scalloped colorful vintage bottle cap roof seated snugly onto the moss mound!
    const capA = roomMeta.id === 'alley' ? [0.88, 0.22, 0.58] : [0.88, 0.31, 0.24];
    const capB = [0.96, 0.88, 0.72];
    this._drawMesh(this.meshes.cap, m4Simple(nx, 0.22, nz, 0.06, 0.28, -0.04, 1.08, 1.12, 1.08), {
      mode: 7, color: capA, colorB: capB, metal: 0.55, rough: 0.24,
    });
    // Warm golden sanctuary floor spill halo right in front of the arch
    this._drawMesh(this.meshes.plane, m4Simple(nx, 0.028, nz + 0.78, 0, 0, 0, 1.65, 1, 1.65), {
      mode: 6, color: [1.0, 0.74, 0.28], opacity: 0.78, pattern: 0, depthWrite: false,
    });
    // Warm glowing nest doorway arch lantern
    const pulse = 0.88 + 0.14 * Math.sin(t * 4.2);
    this._drawMesh(this.meshes.sphere, m4Simple(nx, 0.22, nz + 0.56, 0, 0, 0, 0.52, 0.42, 0.22), {
      mode: 8, color: [1.0, 0.72, 0.28], emissive: scale3([1.0, 0.65, 0.22], pulse * 1.1),
    });
    // Leaning pearl button shield
    this._drawMesh(this.meshes.cyl, m4Simple(nx - 0.68, 0.24, nz + 0.42, Math.PI * 0.46, 0.4, 0, 0.46, 0.06, 0.46), {
      color: [0.94, 0.91, 0.84], colorB: [1.0, 0.98, 0.95], rough: 0.18, metal: 0.2,
    });
    // Shiny silver thimble chimney beside the hideout
    this._drawMesh(this.meshes.pot, m4Simple(nx + 0.76, 0.22, nz + 0.3, 0, 0, 0, 0.46, 0.78, 0.46), {
      color: [0.76, 0.8, 0.86], colorB: [0.94, 0.96, 1.0], metal: 0.9, rough: 0.22,
    });

    // Unlocked treasures physically orbiting / resting around the cozy nest!
    for (let i = 0; i < nestItems.length; i++) {
      const item = nestItems[i];
      const ang = (i / Math.max(4, nestItems.length)) * Math.PI * 1.45 - 0.45;
      const rx = nx + Math.cos(ang) * 1.08;
      const rz = nz + Math.sin(ang) * 0.95 + 0.15;
      const bob = Math.sin(t * 2.0 + i * 0.9) * 0.03;
      const col = hexToRgb(item.color);
      this._drawMesh(this.meshes.crystal, m4Simple(rx, 0.16 + bob, rz, 0.3, t * 0.8 + i, 0.2, 0.22, 0.22, 0.22), {
        mode: 8, color: col, emissive: scale3(col, 0.85), pattern: i,
      });
    }
  }

  _drawRoach(entity, shell, t, sizeScale = 1.0) {
    const basis = basisFromUpForward(entity.normal || [0, 1, 0], entity.forward || [0, 0, 1]);
    const breath = Math.sin(t * 3.1) * 0.008 * sizeScale;
    const basePos = add3(entity.pos, scale3(basis.up, (0.145 + breath) * sizeScale));
    const speed = entity.speed || 0;
    const walkPhase = entity.walkPhase ?? t * speed * 6.5;

    const hueP = shell?.huePrimary ?? 0.49;
    const hueS = shell?.hueShift ?? 0.86;
    const glow = shell?.glowIntensity ?? 0.72;
    const bodyBase = hslToRgb(hueP, 0.58, 0.28);
    const legCol = [0.36, 0.22, 0.16];
    const legColB = [0.68, 0.4, 0.22];

    const localToWorld = (lx, ly, lz, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
      const worldP = [
        basePos[0] + basis.right[0] * lx * sizeScale + basis.up[0] * ly * sizeScale + basis.forward[0] * lz * sizeScale,
        basePos[1] + basis.right[1] * lx * sizeScale + basis.up[1] * ly * sizeScale + basis.forward[1] * lz * sizeScale,
        basePos[2] + basis.right[2] * lx * sizeScale + basis.up[2] * ly * sizeScale + basis.forward[2] * lz * sizeScale,
      ];
      const entityMat = m4TRS(worldP, basis, [sizeScale, sizeScale, sizeScale]);
      const localMat = m4Simple(0, 0, 0, rx, ry, rz, sx, sy, sz);
      return m4Mul(entityMat, localMat);
    };

    // Sculpted iridescent twin wing shells (elytra!)
    this._drawMesh(this.meshes.elytra, localToWorld(-0.048, 0.04, -0.1, 0.04, -0.05, 0.08, 0.56, 0.64, 0.62), {
      mode: 3, huePrimary: hueP, hueShift: hueS, glow, rough: 0.1, metal: 0.64,
    });
    this._drawMesh(this.meshes.elytra, localToWorld(0.048, 0.04, -0.1, 0.04, 0.05, -0.08, 0.56, 0.64, 0.62), {
      mode: 3, huePrimary: hueP, hueShift: hueS, glow, rough: 0.1, metal: 0.64,
    });
    // Underside abdomen
    this._drawMesh(this.meshes.elytra, localToWorld(0, -0.02, -0.11, 0, 0, 0, 0.54, 0.42, 0.56), {
      color: bodyBase, colorB: legColB, rough: 0.35, metal: 0.25,
    });
    // Polished iridescent pronotum hood (neck shield)
    this._drawMesh(this.meshes.pronotum, localToWorld(0, 0.055, 0.23, 0.1, 0, 0, 0.56, 0.62, 0.56), {
      mode: 3, huePrimary: hueP + 0.04, hueShift: hueS, glow: glow * 1.15, rough: 0.1, metal: 0.68,
    });
    // Charming sculpted head
    this._drawMesh(this.meshes.sphere, localToWorld(0, 0.015, 0.38, 0.25, 0, 0, 0.19, 0.16, 0.18), {
      color: [0.32, 0.19, 0.13], colorB: [0.68, 0.42, 0.24], rough: 0.22, metal: 0.3,
    });
    // Expressive bright amber-gold eyes
    this._drawMesh(this.meshes.sphere, localToWorld(-0.075, 0.045, 0.43, 0, 0, 0, 0.068, 0.078, 0.068), {
      mode: 8, color: [0.98, 0.72, 0.25], emissive: [0.55, 0.38, 0.08],
    });
    this._drawMesh(this.meshes.sphere, localToWorld(0.075, 0.045, 0.43, 0, 0, 0, 0.068, 0.078, 0.068), {
      mode: 8, color: [0.98, 0.72, 0.25], emissive: [0.55, 0.38, 0.08],
    });

    // Sweeping expressive spring antennae!
    const antSway = Math.sin(t * 2.7) * 0.14 + Math.min(0.2, speed * 0.08);
    const antPitch = Math.cos(t * 2.1) * 0.1 - 0.12;
    this._drawMesh(this.meshes.antenna, localToWorld(0.055, 0.05, 0.44, antPitch, 0.22 + antSway, -0.1, 0.9, 0.9, 0.9), {
      mode: 8, color: [0.95, 0.62, 0.38], emissive: scale3(hslToRgb(hueS, 0.85, 0.62), glow * 0.7),
    });
    this._drawMesh(this.meshes.antenna, localToWorld(-0.055, 0.05, 0.44, antPitch, -0.22 - antSway, 0.1, -0.9, 0.9, 0.9), {
      mode: 8, color: [0.95, 0.62, 0.38], emissive: scale3(hslToRgb(hueS, 0.85, 0.62), glow * 0.7),
    });

    // 6 Articulated Tripod-Gait Legs (two-segment femur + tibia!)
    const legs = [
      { side: -1, z: 0.16, sweep: 0.42, phase: 0 },
      { side: 1, z: 0.16, sweep: 0.42, phase: Math.PI },
      { side: -1, z: -0.02, sweep: 0.0, phase: Math.PI },
      { side: 1, z: -0.02, sweep: 0.0, phase: 0 },
      { side: -1, z: -0.20, sweep: -0.45, phase: 0 },
      { side: 1, z: -0.20, sweep: -0.45, phase: Math.PI },
    ];
    const amp = Math.min(1, speed * 0.65);
    for (const lg of legs) {
      const swing = Math.sin(walkPhase + lg.phase) * 0.38 * amp;
      const lift = Math.max(0, Math.cos(walkPhase + lg.phase)) * 0.26 * amp;
      // Femur angled out & slightly up
      this._drawMesh(
        this.meshes.cyl,
        localToWorld(lg.side * 0.15, -0.02 + lift * 0.06, lg.z + swing * 0.05, 0.12, lg.side * lg.sweep, lg.side * (1.22 - lift * 0.6), 0.028, 0.22, 0.028),
        { color: legCol, colorB: legColB, rough: 0.42 }
      );
      // Tibia angled gracefully down to the wet tile!
      this._drawMesh(
        this.meshes.cyl,
        localToWorld(lg.side * 0.27, -0.095 + lift * 0.08, lg.z + swing * 0.12, -0.1, lg.side * (lg.sweep + 0.1), lg.side * 0.34, 0.02, 0.22, 0.02),
        { color: legColB, colorB: [0.85, 0.56, 0.32], rough: 0.38 }
      );
    }

    // Floating carried lantern crumb or crystal right above the back!
    if (entity.carrying) {
      const cCol = hexToRgb(entity.carrying.color || '#ffd166');
      this._drawMesh(this.meshes.sphere, localToWorld(0, 0.28 + Math.sin(t * 5) * 0.02, 0.05, 0, t, 0, 0.2, 0.18, 0.2), {
        mode: 8, color: cCol, emissive: scale3(cCol, 1.1),
      });
    }
  }

  _drawAuroraRibbon(from, to, colA, colB, width, opacity, t) {
    const gl = this.gl;
    const pts = [];
    const segs = 22;
    for (let i = 0; i <= segs; i++) {
      const k = i / segs;
      const arch = Math.sin(k * Math.PI) * 0.42;
      const swirl = Math.sin(k * 7.0 - t * 2.2) * 0.18 * Math.sin(k * Math.PI);
      const lift = Math.cos(k * 5.0 - t * 1.7) * 0.12 * Math.sin(k * Math.PI);
      pts.push([
        lerp(from[0], to[0], k) + swirl,
        lerp(from[1], to[1], k) + arch + lift,
        lerp(from[2], to[2], k) - swirl * 0.6,
      ]);
    }
    const data = buildRibbonData(pts, width);
    gl.bindVertexArray(this.ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonUvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.uvs, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ribbonIdxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.DYNAMIC_DRAW);
    gl.uniform3fv(this.ribbonProg.u.uColorA, colA);
    gl.uniform3fv(this.ribbonProg.u.uColorB, colB);
    gl.uniform1f(this.ribbonProg.u.uOpacity, opacity);
    gl.drawElements(gl.TRIANGLES, data.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }

  _drawParticles(sim) {
    const gl = this.gl;
    const count = Math.min(this.maxParticles, sim.particles.length);
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const p = sim.particles[i];
      this.pPos[i * 3 + 0] = p.x;
      this.pPos[i * 3 + 1] = p.y;
      this.pPos[i * 3 + 2] = p.z;
      this.pCol[i * 3 + 0] = p.r;
      this.pCol[i * 3 + 1] = p.g;
      this.pCol[i * 3 + 2] = p.b;
      this.pSize[i] = p.size;
      this.pAlpha[i] = p.alpha;
    }
    gl.useProgram(this.particleProg.program);
    gl.uniformMatrix4fv(this.particleProg.u.uProjView, false, this.projView);
    gl.uniform1f(this.particleProg.u.uPixelRatio, this.pixelRatio);
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pPosBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pPos.subarray(0, count * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pColBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pCol.subarray(0, count * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pSizeBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pSize.subarray(0, count));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pAlphaBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pAlpha.subarray(0, count));
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
  }

  _drawMesh(mesh, modelMat, opts = {}) {
    const gl = this.gl;
    const u = this.surfaceProg.u;
    const normalMat = new Float32Array([
      modelMat[0], modelMat[1], modelMat[2],
      modelMat[4], modelMat[5], modelMat[6],
      modelMat[8], modelMat[9], modelMat[10],
    ]);
    // Safe orthonormal-ish inverse-transpose scaling per axis
    for (let c = 0; c < 3; c++) {
      const lenSq = normalMat[c * 3] ** 2 + normalMat[c * 3 + 1] ** 2 + normalMat[c * 3 + 2] ** 2;
      if (lenSq > 1e-6) {
        const inv = 1 / Math.sqrt(lenSq);
        normalMat[c * 3] *= inv;
        normalMat[c * 3 + 1] *= inv;
        normalMat[c * 3 + 2] *= inv;
      }
    }

    if (opts.depthWrite === false) gl.depthMask(false);
    gl.uniformMatrix4fv(u.uModel, false, modelMat);
    gl.uniformMatrix3fv(u.uNormalMat, false, normalMat);
    gl.uniform1f(u.uMode, opts.mode ?? 0);
    gl.uniform3fv(u.uColor, opts.color ?? [0.6, 0.6, 0.6]);
    gl.uniform3fv(u.uColorB, opts.colorB ?? opts.color ?? [0.7, 0.7, 0.7]);
    gl.uniform3fv(u.uEmissive, opts.emissive ?? [0, 0, 0]);
    gl.uniform1f(u.uMetallic, opts.metal ?? 0.08);
    gl.uniform1f(u.uRoughness, opts.rough ?? 0.55);
    gl.uniform1f(u.uOpacity, clamp(opts.opacity ?? 1.0, 0, 1));
    gl.uniform1f(u.uHuePrimary, opts.huePrimary ?? 0.49);
    gl.uniform1f(u.uHueShift, opts.hueShift ?? 0.86);
    gl.uniform1f(u.uGlow, opts.glow ?? 0.72);
    gl.uniform1f(u.uPattern, opts.pattern ?? 0);

    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    if (opts.depthWrite === false) gl.depthMask(true);
  }
}
