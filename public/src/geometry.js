// Procedural 3D mesh generator for CARAPACE Engine (zero external model assets!).

export function createPlane(w = 1, h = 1, segX = 1, segZ = 1) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = (vz - 0.5) * h;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const x = (vx - 0.5) * w;
      pos.push(x, 0, z);
      norm.push(0, 1, 0);
      uv.push(vx, vz);
    }
  }
  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return buildMesh(pos, norm, uv, idx);
}

export function createVerticalQuad(w = 1, h = 1) {
  const hw = w * 0.5, hh = h * 0.5;
  const pos = [
    -hw, -hh, 0,
     hw, -hh, 0,
     hw,  hh, 0,
    -hw,  hh, 0,
  ];
  const norm = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  const idx = [0, 1, 2, 0, 2, 3];
  return buildMesh(pos, norm, uv, idx);
}

export function createBox(w = 1, h = 1, d = 1) {
  const hx = w * 0.5, hy = h * 0.5, hz = d * 0.5;
  const faces = [
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
  ];
  const pos = [], norm = [], uv = [], idx = [];
  faces.forEach((f, fi) => {
    const o = fi * 4;
    for (const p of f.v) pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i++) norm.push(f.n[0], f.n[1], f.n[2]);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return buildMesh(pos, norm, uv, idx);
}

export function createSphere(radius = 0.5, latSeg = 14, lonSeg = 20, sx = 1, sy = 1, sz = 1) {
  const pos = [], norm = [], uv = [], idx = [];
  for (let y = 0; y <= latSeg; y++) {
    const v = y / latSeg;
    const phi = v * Math.PI;
    for (let x = 0; x <= lonSeg; x++) {
      const u = x / lonSeg;
      const theta = u * Math.PI * 2;
      const nx = -Math.cos(theta) * Math.sin(phi);
      const ny = Math.cos(phi);
      const nz = Math.sin(theta) * Math.sin(phi);
      pos.push(nx * radius * sx, ny * radius * sy, nz * radius * sz);
      const invL = 1 / Math.hypot(nx / sx, ny / sy, nz / sz);
      norm.push((nx / sx) * invL, (ny / sy) * invL, (nz / sz) * invL);
      uv.push(u, v);
    }
  }
  const stride = lonSeg + 1;
  for (let y = 0; y < latSeg; y++) {
    for (let x = 0; x < lonSeg; x++) {
      const a = y * stride + x;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return buildMesh(pos, norm, uv, idx);
}

export function createCylinder(rTop = 0.5, rBot = 0.5, height = 1, segs = 16, openEnded = false) {
  const pos = [], norm = [], uv = [], idx = [];
  const hh = height * 0.5;
  const slope = (rBot - rTop) / height;

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const nLen = Math.hypot(1, slope);
    const nx = ca / nLen, ny = slope / nLen, nz = sa / nLen;
    pos.push(ca * rTop, hh, sa * rTop);
    norm.push(nx, ny, nz);
    uv.push(u, 1);

    pos.push(ca * rBot, -hh, sa * rBot);
    norm.push(nx, ny, nz);
    uv.push(u, 0);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }

  if (!openEnded) {
    // Top cap
    const topCenter = pos.length / 3;
    pos.push(0, hh, 0); norm.push(0, 1, 0); uv.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * rTop, hh, Math.sin(a) * rTop);
      norm.push(0, 1, 0);
      uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    }
    for (let i = 0; i < segs; i++) idx.push(topCenter, topCenter + 1 + i + 1, topCenter + 1 + i);

    // Bottom cap
    const botCenter = pos.length / 3;
    pos.push(0, -hh, 0); norm.push(0, -1, 0); uv.push(0.5, 0.5);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * rBot, -hh, Math.sin(a) * rBot);
      norm.push(0, -1, 0);
      uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    }
    for (let i = 0; i < segs; i++) idx.push(botCenter, botCenter + 1 + i, botCenter + 1 + i + 1);
  }
  return buildMesh(pos, norm, uv, idx);
}

// Scalloped bottle cap dome for the cozy Stray-style nest roof!
export function createBottleCap(radius = 0.72, height = 0.22, teeth = 20) {
  const pos = [], norm = [], uv = [], idx = [];
  const segs = teeth * 2;
  const topCenter = 0;
  pos.push(0, height, 0); norm.push(0, 1, 0); uv.push(0.5, 0.5);

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r = radius * (0.94 + 0.06 * Math.sin(a * teeth));
    pos.push(Math.cos(a) * r, height * 0.92, Math.sin(a) * r);
    norm.push(Math.cos(a) * 0.15, 0.98, Math.sin(a) * 0.15);
    uv.push(0.5 + Math.cos(a) * 0.45, 0.5 + Math.sin(a) * 0.45);
  }
  for (let i = 0; i < segs; i++) idx.push(topCenter, 1 + i + 1, 1 + i);

  const skirtStart = pos.length / 3;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const crimp = 1.0 + 0.09 * Math.sin(a * teeth);
    const rTop = radius * 0.96 * crimp;
    const rBot = radius * 1.08 * crimp;
    pos.push(Math.cos(a) * rTop, height * 0.92, Math.sin(a) * rTop);
    norm.push(Math.cos(a), 0.25, Math.sin(a));
    uv.push(i / segs, 1);
    pos.push(Math.cos(a) * rBot, 0, Math.sin(a) * rBot);
    norm.push(Math.cos(a), 0.1, Math.sin(a));
    uv.push(i / segs, 0);
  }
  for (let i = 0; i < segs; i++) {
    const a = skirtStart + i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  return buildMesh(pos, norm, uv, idx);
}

// Curved emerald fern leaf frond
export function createFernFrond() {
  const pos = [], norm = [], uv = [], idx = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * 1.05;
    const y = Math.sin(t * Math.PI * 0.85) * 0.36 - t * t * 0.16;
    const w = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.23;
    pos.push(-w, y, z, w, y, z);
    norm.push(-0.18, 0.95, 0.22, 0.18, 0.95, 0.22);
    uv.push(0, t, 1, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  return buildMesh(pos, norm, uv, idx);
}

// Graceful honey/water puddle disc with organic wavy silhouette
export function createPuddle(segs = 32) {
  const pos = [0, 0, 0], norm = [0, 1, 0], uv = [0.5, 0.5], idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const r = 0.82 + 0.12 * Math.sin(a * 3.0 + 0.6) + 0.07 * Math.cos(a * 5.0 - 0.8);
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    norm.push(0, 1, 0);
    uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
  }
  for (let i = 0; i < segs; i++) idx.push(0, 1 + i + 1, 1 + i);
  return buildMesh(pos, norm, uv, idx);
}

// Sculpted gem/star octacrystal for rare treasures & origami stars
export function createOctaCrystal() {
  const verts = [
    [0, 0.65, 0], [0.46, 0, 0], [0, 0, 0.46], [-0.46, 0, 0], [0, 0, -0.46], [0, -0.5, 0],
  ];
  const tris = [
    [0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4],
    [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1],
  ];
  const pos = [], norm = [], uv = [], idx = [];
  tris.forEach((t, ti) => {
    const a = verts[t[0]], b = verts[t[1]], c = verts[t[2]];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    pos.push(...a, ...b, ...c);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uv.push(0.5, 1, 0, 0, 1, 0);
    idx.push(ti * 3, ti * 3 + 1, ti * 3 + 2);
  });
  return buildMesh(pos, norm, uv, idx);
}

// Build a sculpted tapered arc for expressive cockroach antennae segments
export function createAntennaCurve(length = 0.72, arch = 0.16, sweep = 0.24, segs = 12) {
  const pos = [], norm = [], uv = [], idx = [];
  const ring = 6;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const cx = sweep * t * t;
    const cy = Math.sin(t * Math.PI * 0.92) * arch;
    const cz = t * length;
    const rad = 0.015 * (1 - t * 0.72);
    for (let j = 0; j <= ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const nx = Math.cos(a), ny = Math.sin(a);
      pos.push(cx + nx * rad, cy + ny * rad, cz);
      norm.push(nx, ny, 0.15);
      uv.push(t, j / ring);
    }
  }
  const stride = ring + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * stride + j;
      idx.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  return buildMesh(pos, norm, uv, idx);
}

// Build a smooth glowing aurora scent ribbon between control points
export function buildRibbonData(points, halfWidth = 0.09) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const t = i / Math.max(1, points.length - 1);
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - prev[0], dz = next[2] - prev[2];
    const dl = Math.hypot(dx, dz) || 1;
    // Ribbon rises softly vertically like northern lights + slight sideways ripple
    const sx = (-dz / dl) * halfWidth * 0.35;
    const sz = (dx / dl) * halfWidth * 0.35;
    const h = halfWidth * (0.65 + 0.55 * Math.sin(t * Math.PI));
    pos.push(p[0] - sx, p[1] - h * 0.35, p[2] - sz);
    uv.push(t, 0);
    pos.push(p[0] + sx, p[1] + h, p[2] + sz);
    uv.push(t, 1);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return {
    positions: new Float32Array(pos),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}

function buildMesh(pos, norm, uv, idx) {
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}
