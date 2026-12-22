// Climbable room space definitions & surface-normal transition math for CARAPACE Engine.
// Supports seamless walking on floor AND straight up the cathedral walls (left, back, right)!

import { clamp, lerp3, norm3 } from './math.js';

export const ROOM_BOUNDS = {
  minX: -4.45,
  maxX: 4.45,
  minZ: -4.25,
  maxZ: 4.15,
  minY: 0.0,
  maxY: 3.35,
};

// Distance to nearest wall edge where the roach smoothly curves from floor ↔ wall
export function resolveRoomSurface(pos, normal, desiredPos) {
  let x = desiredPos[0];
  let y = desiredPos[1];
  let z = desiredPos[2];
  let n = [...normal];

  const isFloor = n[1] > 0.65;
  const isBack = n[2] > 0.65;
  const isLeft = n[0] > 0.65;
  const isRight = n[0] < -0.65;

  if (isFloor) {
    y = 0;
    if (z <= ROOM_BOUNDS.minZ) {
      z = ROOM_BOUNDS.minZ;
      y = 0.08;
      n = [0, 0, 1];
    } else if (x <= ROOM_BOUNDS.minX) {
      x = ROOM_BOUNDS.minX;
      y = 0.08;
      n = [1, 0, 0];
    } else if (x >= ROOM_BOUNDS.maxX) {
      x = ROOM_BOUNDS.maxX;
      y = 0.08;
      n = [-1, 0, 0];
    } else if (z > ROOM_BOUNDS.maxZ) {
      z = ROOM_BOUNDS.maxZ;
    }
  } else if (isBack) {
    z = ROOM_BOUNDS.minZ;
    x = clamp(x, ROOM_BOUNDS.minX + 0.08, ROOM_BOUNDS.maxX - 0.08);
    y = clamp(y, 0.0, ROOM_BOUNDS.maxY);
    if (y <= 0.02) {
      y = 0;
      z = ROOM_BOUNDS.minZ + 0.1;
      n = [0, 1, 0];
    } else if (desiredPos[0] <= ROOM_BOUNDS.minX) {
      x = ROOM_BOUNDS.minX + 0.06;
      z = ROOM_BOUNDS.minZ + 0.1;
      n = [1, 0, 0];
    } else if (desiredPos[0] >= ROOM_BOUNDS.maxX) {
      x = ROOM_BOUNDS.maxX - 0.06;
      z = ROOM_BOUNDS.minZ + 0.1;
      n = [-1, 0, 0];
    }
  } else if (isLeft) {
    x = ROOM_BOUNDS.minX;
    z = clamp(z, ROOM_BOUNDS.minZ + 0.08, ROOM_BOUNDS.maxZ - 0.2);
    y = clamp(y, 0.0, ROOM_BOUNDS.maxY);
    if (y <= 0.02) {
      y = 0;
      x = ROOM_BOUNDS.minX + 0.1;
      n = [0, 1, 0];
    } else if (desiredPos[2] <= ROOM_BOUNDS.minZ) {
      z = ROOM_BOUNDS.minZ + 0.06;
      x = ROOM_BOUNDS.minX + 0.1;
      n = [0, 0, 1];
    }
  } else if (isRight) {
    x = ROOM_BOUNDS.maxX;
    z = clamp(z, ROOM_BOUNDS.minZ + 0.08, ROOM_BOUNDS.maxZ - 0.2);
    y = clamp(y, 0.0, ROOM_BOUNDS.maxY);
    if (y <= 0.02) {
      y = 0;
      x = ROOM_BOUNDS.maxX - 0.1;
      n = [0, 1, 0];
    } else if (desiredPos[2] <= ROOM_BOUNDS.minZ) {
      z = ROOM_BOUNDS.minZ + 0.06;
      x = ROOM_BOUNDS.maxX - 0.1;
      n = [0, 0, 1];
    }
  } else {
    y = Math.max(0, y);
    n = [0, 1, 0];
  }

  return {
    pos: [x, y, z],
    normal: norm3(n, [0, 1, 0]),
  };
}

// Compute decorative hideout spots per room (potted ferns, table leg shadow, nest dome)
export function getRoomLayout(roomId) {
  if (roomId === 'alley') {
    return {
      nestPos: [-2.5, 0, -2.0],
      tablePos: [2.7, 0, -2.1],
      ferns: [
        { pos: [3.6, 0, -3.5], scale: 1.05 },
        { pos: [-3.85, 0, -3.35], scale: 0.92 },
        { pos: [1.3, 0, -3.75], scale: 0.85 },
      ],
      puddles: [
        { x: 0.2, z: 0.3, rx: 1.35, rz: 0.95, rot: 0.35 },
        { x: 2.3, z: 1.5, rx: 1.0, rz: 0.72, rot: -0.45 },
        { x: -2.4, z: 1.7, rx: 0.95, rz: 0.65, rot: 0.2 },
      ],
      pipes: [-3.65, -3.32, 3.55],
      windowCenter: 0.3,
    };
  }
  if (roomId === 'conservatory') {
    return {
      nestPos: [0.0, 0, -2.7],
      tablePos: [-3.0, 0, -1.5],
      ferns: [
        { pos: [-3.4, 0, -3.3], scale: 1.25 },
        { pos: [3.3, 0, -3.2], scale: 1.3 },
        { pos: [3.5, 0, 1.4], scale: 1.1 },
        { pos: [-3.6, 0, 1.7], scale: 1.0 },
        { pos: [1.5, 0, -3.6], scale: 0.9 },
      ],
      puddles: [
        { x: 0.0, z: 1.0, rx: 1.5, rz: 1.05, rot: 0.1 },
        { x: -2.0, z: -0.5, rx: 0.95, rz: 0.68, rot: -0.3 },
        { x: 2.6, z: 1.9, rx: 0.9, rz: 0.7, rot: 0.4 },
      ],
      pipes: [-2.15, 2.15],
      windowCenter: 0.0,
    };
  }
  // Default: Emerald Kitchen cathedral
  return {
    nestPos: [2.3, 0, -2.2],
    tablePos: [-2.7, 0, -0.7],
    ferns: [
      { pos: [-1.1, 0, -3.55], scale: 1.05 },
      { pos: [1.3, 0, -3.55], scale: 0.95 },
      { pos: [-3.6, 0, -3.4], scale: 1.15 },
      { pos: [3.75, 0, 2.1], scale: 0.9 },
    ],
    puddles: [
      { x: -0.4, z: 0.7, rx: 1.3, rz: 0.88, rot: 0.28 },
      { x: 2.6, z: 1.5, rx: 0.92, rz: 0.62, rot: -0.32 },
      { x: -2.3, z: -2.0, rx: 0.98, rz: 0.66, rot: 0.18 },
    ],
    pipes: [-1.95, -1.62, 0.75],
    windowCenter: -0.25,
  };
}

export function isPointSheltered(pos, layout) {
  const dx = pos[0] - layout.nestPos[0];
  const dz = pos[2] - layout.nestPos[2];
  if (pos[1] < 0.8 && Math.hypot(dx, dz) < 1.15) return true;
  if (pos[1] > 1.25) return true; // High on the wall = safe from sweeping broom shadow!
  for (const f of layout.ferns) {
    if (Math.hypot(pos[0] - f.pos[0], pos[2] - f.pos[2]) < 0.78 && pos[1] < 0.9) return true;
  }
  return false;
}

export function smoothNormal(current, target, dt) {
  return norm3(lerp3(current, target, 1 - Math.exp(-10 * dt)), target);
}
