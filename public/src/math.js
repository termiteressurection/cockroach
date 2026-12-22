// Custom minimal linear algebra core for CARAPACE Engine (zero dependencies).

export function v3(x = 0, y = 0, z = 0) {
  return [x, y, z];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function len3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function norm3(a, fallback = [0, 1, 0]) {
  const l = len3(a);
  if (l < 1e-6) return [fallback[0], fallback[1], fallback[2]];
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function clamp(x, min, max) {
  return Math.max(min, Math.min(max, x));
}

export function damp(cur, target, lambda, dt) {
  return lerp(cur, target, 1 - Math.exp(-lambda * dt));
}

export function damp3(cur, target, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  return [
    cur[0] + (target[0] - cur[0]) * k,
    cur[1] + (target[1] - cur[1]) * k,
    cur[2] + (target[2] - cur[2]) * k,
  ];
}

export function projectOntoPlane(v, normal) {
  const d = dot3(v, normal);
  return [v[0] - normal[0] * d, v[1] - normal[1] * d, v[2] - normal[2] * d];
}

export function hexToRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function hslToRgb(h, s, l) {
  const hh = ((h % 1) + 1) % 1;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  const seg = Math.floor(hh * 6);
  if (seg === 0) { r = c; g = x; }
  else if (seg === 1) { r = x; g = c; }
  else if (seg === 2) { g = c; b = x; }
  else if (seg === 3) { g = x; b = c; }
  else if (seg === 4) { r = x; b = c; }
  else { r = c; b = x; }
  return [r + m, g + m, b + m];
}

// Column-major 4x4 matrix helpers for WebGL2
export function m4Identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

export function m4Mul(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

export function m4Perspective(fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function m4LookAt(eye, target, up = [0, 1, 0]) {
  const z = norm3(sub3(eye, target), [0, 0, 1]);
  const x = norm3(cross3(up, z), [1, 0, 0]);
  const y = cross3(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1,
  ]);
}

export function m4TRS(pos, rotBasis, scale = [1, 1, 1]) {
  // rotBasis: { right, up, forward } orthonormal basis; local +Z = forward, +Y = up, +X = right
  const r = rotBasis.right;
  const u = rotBasis.up;
  const f = rotBasis.forward;
  const sx = Array.isArray(scale) ? scale[0] : scale;
  const sy = Array.isArray(scale) ? scale[1] : scale;
  const sz = Array.isArray(scale) ? scale[2] : scale;
  return new Float32Array([
    r[0] * sx, r[1] * sx, r[2] * sx, 0,
    u[0] * sy, u[1] * sy, u[2] * sy, 0,
    f[0] * sz, f[1] * sz, f[2] * sz, 0,
    pos[0], pos[1], pos[2], 1,
  ]);
}

export function m4Simple(tx, ty, tz, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);

  // Y * X * Z rotation order
  const m00 = cy * cz + syr * sxr * szr;
  const m01 = cz * syr * sxr - cy * szr;
  const m02 = cx * syr;
  const m10 = cx * szr;
  const m11 = cx * cz;
  const m12 = -sxr;
  const m20 = cy * sxr * szr - cz * syr;
  const m21 = syr * szr + cy * cz * sxr;
  const m22 = cy * cx;

  return new Float32Array([
    m00 * sx, m10 * sx, m20 * sx, 0,
    m01 * sy, m11 * sy, m21 * sy, 0,
    m02 * sz, m12 * sz, m22 * sz, 0,
    tx, ty, tz, 1,
  ]);
}

export function basisFromUpForward(up, forward) {
  const u = norm3(up, [0, 1, 0]);
  let f = projectOntoPlane(forward, u);
  if (len3(f) < 1e-4) {
    const ref = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    f = cross3(u, ref);
  }
  f = norm3(f, [0, 0, 1]);
  const r = norm3(cross3(u, f), [1, 0, 0]);
  f = norm3(cross3(r, u), f);
  return { right: r, up: u, forward: f };
}
