// LEVEL 01: THE SHATTERED NAVE
// A raw 1985 stained-glass physics sandbox gauntlet:
// Spawn beneath the shattered rose window → bowl down domino hymn-slabs → shatter leaded glass barriers →
// push/stack glass crates or catapult off the seesaw plank → smash the High Altar Reliquary Seal!

export const LEVEL_01 = {
  id: 'nave-01',
  name: '01 · THE SHATTERED NAVE',
  subtitle: 'Break the glass barriers. Topple the choir slabs. Reach the Altar Seal.',
  bounds: { minX: -5.4, maxX: 5.4, minZ: -11.5, maxZ: 6.2 },
  playerSpawn: [0, 0, 4.4],
  altarSealPos: [0, 1.55, -9.2],

  // Static solid stone architecture (collidable!)
  solids: [
    // Low chancel step leading up to the High Altar
    { id: 'chancel-1', kind: 'stone', x: 0, y: 0.25, z: -7.2, sx: 11.0, sy: 0.5, sz: 4.8 },
    { id: 'chancel-2', kind: 'stone', x: 0, y: 0.72, z: -9.3, sx: 6.4, sy: 0.46, sz: 3.4 },
    // Left & right nave colonnade pillars (dramatic gothic silhouette + bounce walls!)
    { id: 'pillar-l1', kind: 'pillar', x: -4.2, y: 3.2, z: 2.0, sx: 0.9, sy: 6.4, sz: 0.9 },
    { id: 'pillar-r1', kind: 'pillar', x: 4.2, y: 3.2, z: 2.0, sx: 0.9, sy: 6.4, sz: 0.9 },
    { id: 'pillar-l2', kind: 'pillar', x: -4.2, y: 3.2, z: -2.8, sx: 0.9, sy: 6.4, sz: 0.9 },
    { id: 'pillar-r2', kind: 'pillar', x: 4.2, y: 3.2, z: -2.8, sx: 0.9, sy: 6.4, sz: 0.9 },
    { id: 'pillar-l3', kind: 'pillar', x: -4.2, y: 3.2, z: -7.2, sx: 0.9, sy: 6.4, sz: 0.9 },
    { id: 'pillar-r3', kind: 'pillar', x: 4.2, y: 3.2, z: -7.2, sx: 0.9, sy: 6.4, sz: 0.9 },
    // Low stone altar pedestal
    { id: 'altar-base', kind: 'altar', x: 0, y: 1.25, z: -9.2, sx: 2.1, sy: 0.65, sz: 1.3 },
    // Side stone steps to help climb or roll orbs cleanly
    { id: 'step-l', kind: 'stone', x: -2.7, y: 0.2, z: -4.4, sx: 2.0, sy: 0.4, sz: 1.2 },
    { id: 'step-r', kind: 'stone', x: 2.7, y: 0.2, z: -4.4, sx: 2.0, sy: 0.4, sz: 1.2 },
  ],

  // Tall flickering church wax candles decorating the nave
  candles: [
    [-3.1, 0, 3.2, 0.9], [3.1, 0, 3.2, 1.1],
    [-3.1, 0, -0.5, 1.3], [3.1, 0, -0.5, 0.8],
    [-2.1, 0.5, -6.2, 1.0], [2.1, 0.5, -6.2, 1.0],
    [-1.4, 0.95, -9.2, 1.4], [1.4, 0.95, -9.2, 1.4],
  ],

  // Physical seesaw plank right before the chancel steps!
  seesaw: {
    x: 0, pivotY: 0.34, z: -4.1,
    halfLen: 2.35, width: 1.15, thick: 0.16,
    angle: 0.14,
  },

  // Dynamic rigid-body sandbox props!
  props: [
    // Opening fragile leaded glass wall right ahead — smash straight through with Shift!
    { kind: 'glass_pane', x: 0, y: 0.85, z: 1.85, sx: 3.1, sy: 1.7, sz: 0.18, seed: 1.2, hp: 1 },
    { kind: 'glass_pane', x: -2.7, y: 0.85, z: 1.85, sx: 1.6, sy: 1.7, sz: 0.18, seed: 2.8, hp: 1 },
    { kind: 'glass_pane', x: 2.7, y: 0.85, z: 1.85, sx: 1.6, sy: 1.7, sz: 0.18, seed: 4.1, hp: 1 },

    // Mid-nave chain-reaction domino hymn-slabs!
    { kind: 'domino', x: -1.1, y: 0.85, z: 0.4, sx: 0.9, sy: 1.7, sz: 0.22, seed: 1.5 },
    { kind: 'domino', x: -1.1, y: 0.85, z: -0.65, sx: 0.9, sy: 1.7, sz: 0.22, seed: 2.2 },
    { kind: 'domino', x: -1.1, y: 0.85, z: -1.7, sx: 0.9, sy: 1.7, sz: 0.22, seed: 3.1 },
    { kind: 'domino', x: -1.1, y: 0.85, z: -2.75, sx: 0.9, sy: 1.7, sz: 0.22, seed: 4.7 },

    // Right-side stackable leaded glass reliquary cubes (climb & build!)
    { kind: 'glass_cube', x: 2.0, y: 0.42, z: 0.1, sx: 0.84, sy: 0.84, sz: 0.84, seed: 5.2 },
    { kind: 'glass_cube', x: 2.95, y: 0.42, z: -0.25, sx: 0.84, sy: 0.84, sz: 0.84, seed: 6.4 },
    { kind: 'glass_cube', x: 2.45, y: 1.26, z: -0.1, sx: 0.84, sy: 0.84, sz: 0.84, seed: 7.3 },
    { kind: 'glass_cube', x: -2.5, y: 0.42, z: -0.4, sx: 0.84, sy: 0.84, sz: 0.84, seed: 8.1 },
    { kind: 'glass_cube', x: 0.8, y: 0.42, z: -1.2, sx: 0.84, sy: 0.84, sz: 0.84, seed: 9.0 },

    // Heavy rolling brass/ruby bowling orbs!
    { kind: 'orb', x: -1.1, y: 0.42, z: 2.85, radius: 0.42, seed: 3.3 },
    { kind: 'orb', x: 1.25, y: 0.42, z: 0.85, radius: 0.42, seed: 4.4 },

    // Second fragile stained-glass seal wall guarding the High Altar
    { kind: 'glass_pane', x: -1.45, y: 1.35, z: -6.3, sx: 1.9, sy: 1.7, sz: 0.18, seed: 10.2, hp: 1 },
    { kind: 'glass_pane', x: 1.45, y: 1.35, z: -6.3, sx: 1.9, sy: 1.7, sz: 0.18, seed: 11.4, hp: 1 },
    { kind: 'glass_pane', x: 0.0, y: 1.35, z: -6.3, sx: 1.15, sy: 1.7, sz: 0.18, seed: 12.6, hp: 1 },

    // Towering wooden pews / choir blocks flanking the altar
    { kind: 'pew', x: -2.95, y: 0.42, z: -2.0, sx: 1.5, sy: 0.84, sz: 0.56, seed: 2.1 },
    { kind: 'pew', x: 2.95, y: 0.42, z: -2.0, sx: 1.5, sy: 0.84, sz: 0.56, seed: 3.9 },

    // Final objective: The Reliquary Seal Crown sitting atop the High Altar!
    { kind: 'altar_seal', x: 0, y: 2.02, z: -9.2, sx: 0.92, sy: 0.92, sz: 0.92, seed: 13.7, hp: 1 },
  ],
};
