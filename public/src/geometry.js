// Procedural sharp-faceted 1985 CGI geometry builders for CARAPACE — The Shattered Nave.

export function createPlane(w = 1, h = 1) {
  const hw = w * 0.5, hh = h * 0.5;
  return build(
    [-hw, 0, -hh, hw, 0, -hh, hw, 0, hh, -hw, 0, hh],
    [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 2, 1, 0, 3, 2]
  );
}

export function createQuad(w = 1, h = 1) {
  const hw = w * 0.5, hh = h * 0.5;
  return build(
    [-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 0, 1, 0, 1, 1, 0, 1],
    [0, 1, 2, 0, 2, 3]
  );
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
  faces.forEach((f, i) => {
    const o = i * 4;
    for (const p of f.v) pos.push(...p);
    for (let k = 0; k < 4; k++) norm.push(...f.n);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return build(pos, norm, uv, idx);
}

// Low-poly angular faceted icosahedron-style orb (1985 raw CGI brilliance!)
export function createFacetedSphere(radius = 0.5, lat = 7, lon = 10, sx = 1, sy = 1, sz = 1) {
  const pos = [], norm = [], uv = [], idx = [];
  for (let y = 0; y <= lat; y++) {
    const v = y / lat;
    const phi = v * Math.PI;
    for (let x = 0; x <= lon; x++) {
      const u = x / lon;
      const th = u * Math.PI * 2;
      const nx = -Math.cos(th) * Math.sin(phi);
      const ny = Math.cos(phi);
      const nz = Math.sin(th) * Math.sin(phi);
      pos.push(nx * radius * sx, ny * radius * sy, nz * radius * sz);
      norm.push(nx, ny, nz);
      uv.push(u, v);
    }
  }
  const s = lon + 1;
  for (let y = 0; y < lat; y++) {
    for (let x = 0; x < lon; x++) {
      const a = y * s + x;
      idx.push(a, a + s, a + 1, a + 1, a + s, a + s + 1);
    }
  }
  return build(pos, norm, uv, idx);
}

// Angular knight-plate cockroach wing blade (jagged leaded stained-glass shard!)
export function createWingBlade() {
  const pos = [
    // Upper armored ridge
    0.0, 0.08, 0.25,
    0.22, 0.11, 0.10,
    0.28, 0.05, -0.25,
    0.16, 0.02, -0.58,
    0.0, 0.05, -0.42,
    0.0, 0.14, 0.0,
    // Thin jagged thickness underside
    0.0, 0.02, 0.25,
    0.22, 0.05, 0.10,
    0.28, -0.01, -0.25,
    0.16, -0.02, -0.58,
    0.0, 0.0, -0.42,
  ];
  const idx = [
    // Top facets
    0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 0, 5,
    // Bottom & sharp edge sides
    6, 10, 7, 7, 10, 8, 8, 10, 9,
    0, 6, 7, 0, 7, 1, 1, 7, 8, 1, 8, 2, 2, 8, 9, 2, 9, 3,
  ];
  const norm = [];
  const uv = [];
  for (let i = 0; i < pos.length / 3; i++) {
    norm.push(0, 1, 0);
    uv.push(pos[i * 3] * 2 + 0.5, pos[i * 3 + 2] + 0.5);
  }
  return build(pos, norm, uv, idx);
}

// Sharp angular medieval knight pronotum cowl / carapace hood
export function createArmorHood() {
  const pos = [
    0.0, 0.16, 0.28,
    -0.27, 0.03, 0.14,
    0.27, 0.03, 0.14,
    -0.31, 0.04, -0.14,
    0.31, 0.04, -0.14,
    0.0, 0.18, -0.16,
    0.0, -0.02, 0.22,
    0.0, -0.02, -0.18,
  ];
  const idx = [
    0, 1, 2, 1, 3, 5, 1, 5, 0, 0, 5, 2, 2, 5, 4, 3, 7, 5, 5, 7, 4,
    1, 6, 3, 2, 4, 6, 3, 6, 7, 4, 7, 6,
  ];
  const norm = [], uv = [];
  for (let i = 0; i < pos.length / 3; i++) {
    norm.push(0, 1, 0);
    uv.push(pos[i * 3] * 2 + 0.5, pos[i * 3 + 2] * 2 + 0.5);
  }
  return build(pos, norm, uv, idx);
}

// Sharp triangular glass debris shard
export function createGlassShard() {
  const pos = [
    0, 0.55, 0.04,
    -0.36, -0.25, 0.03,
    0.42, -0.12, -0.02,
    0.05, 0.18, -0.08,
    -0.28, -0.30, -0.06,
    0.32, -0.24, -0.07,
  ];
  const idx = [0, 1, 2, 3, 5, 4, 0, 3, 1, 1, 3, 4, 0, 2, 3, 2, 5, 3];
  const norm = [], uv = [];
  for (let i = 0; i < pos.length / 3; i++) {
    norm.push(0, 0, 1);
    uv.push(pos[i * 3] + 0.5, pos[i * 3 + 1] + 0.5);
  }
  return build(pos, norm, uv, idx);
}

export function createCylinder(rTop = 0.5, rBot = 0.5, h = 1, segs = 10) {
  const pos = [], norm = [], uv = [], idx = [];
  const hh = h * 0.5;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = u * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    pos.push(ca * rTop, hh, sa * rTop, ca * rBot, -hh, sa * rBot);
    norm.push(ca, 0, sa, ca, 0, sa);
    uv.push(u, 1, u, 0);
  }
  for (let i = 0; i < segs; i++) {
    const o = i * 2;
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  }
  const topC = pos.length / 3;
  pos.push(0, hh, 0); norm.push(0, 1, 0); uv.push(0.5, 0.5);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(a) * rTop, hh, Math.sin(a) * rTop); norm.push(0, 1, 0); uv.push(0.5, 0.5);
  }
  for (let i = 0; i < segs; i++) idx.push(topC, topC + 1 + i + 1, topC + 1 + i);
  return build(pos, norm, uv, idx);
}

// Tapered jagged knight antenna
export function createBladeAntenna() {
  const pos = [], norm = [], uv = [], idx = [];
  const segs = 7;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const cx = t * t * 0.24;
    const cy = Math.sin(t * Math.PI * 0.9) * 0.22;
    const cz = t * 0.72;
    const w = 0.022 * (1 - t * 0.72);
    pos.push(cx - w, cy, cz, cx + w, cy, cz, cx, cy + w * 1.4, cz);
    norm.push(-1, 0, 0, 1, 0, 0, 0, 1, 0);
    uv.push(0, t, 1, t, 0.5, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4, a + 2, a, a + 5, a, a + 3, a + 5);
  }
  return build(pos, norm, uv, idx);
}

// Jagged octagonal Altar Reliquary Seal crystal
export function createReliquarySeal() {
  const pos = [
    0, 0.72, 0, 0, -0.72, 0,
    0.54, 0, 0, 0.38, 0.16, 0.38, 0, 0, 0.54, -0.38, 0.16, 0.38,
    -0.54, 0, 0, -0.38, 0.16, -0.38, 0, 0, -0.54, 0.38, 0.16, -0.38,
  ];
  const idx = [];
  for (let i = 0; i < 8; i++) {
    const a = 2 + i;
    const b = 2 + ((i + 1) % 8);
    idx.push(0, b, a, 1, a, b);
  }
  const norm = [], uv = [];
  for (let i = 0; i < pos.length / 3; i++) {
    norm.push(0, 1, 0);
    uv.push(pos[i * 3] + 0.5, pos[i * 3 + 1] + 0.5);
  }
  return build(pos, norm, uv, idx);
}

function build(pos, norm, uv, idx) {
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    uvs: new Float32Array(uv),
    indices: new Uint16Array(idx),
  };
}
