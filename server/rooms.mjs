// Shared room blueprints for CARAPACE's living cathedral worlds.
// Coordinates: +Y up, room floor sits at y = 0, centered around (0, 0, 0).

export const TREASURE_CATALOG = [
  { key: 'pearl_button', label: 'Pearl Button', color: '#f5efe6' },
  { key: 'brass_thimble', label: 'Brass Thimble', color: '#e6b85c' },
  { key: 'sea_glass', label: 'Cyan Sea Glass', color: '#50e3d6' },
  { key: 'ruby_marble', label: 'Ruby Marble', color: '#f45b84' },
  { key: 'amber_bead', label: 'Amber Bead', color: '#ffae42' },
  { key: 'origami_star', label: 'Origami Star', color: '#c48bff' },
  { key: 'clover_charm', label: 'Emerald Clover', color: '#4fe08a' },
  { key: 'bottle_jewel', label: 'Soda Cap Crown', color: '#ff6f61' },
];

export const ROOM_BLUEPRINTS = [
  {
    id: 'kitchen',
    name: 'Emerald Kitchen',
    subtitle: 'Sunlit tiles, warm honey pools & the bottle-cap sanctuary',
    weather: 'sunrain',
    worldTime: 0.72,
    nestPos: { x: 2.3, y: 0.0, z: -2.2 },
    colors: {
      tileA: '#1d5e58',
      tileB: '#287166',
      tileWarm: '#9c5c43',
      grout: '#122c2a',
      neonA: '#ff5fb4',
      neonB: '#48f0ff',
      sun: '#ffd89a',
      fog: '#1e353d',
    },
    nodes: [
      { kind: 'crumb', x: -1.6, y: 0.0, z: 1.4, label: 'Brioche Lantern', color: '#ffcb6b' },
      { kind: 'crumb', x: 0.4, y: 0.0, z: 2.1, label: 'Sesame Ember', color: '#ffd98a' },
      { kind: 'crumb', x: -3.2, y: 0.0, z: -0.6, label: 'Sugar Crystal', color: '#ffe8b8' },
      { kind: 'crumb', x: 1.5, y: 0.0, z: 0.3, label: 'Cinnamon Spark', color: '#ffad66' },
      { kind: 'crumb', x: -0.8, y: 0.0, z: -2.5, label: 'Honeyed Crumb', color: '#ffc252' },
      { kind: 'honey', x: -0.4, y: 0.0, z: 0.7, label: 'Golden Honey Drop', color: '#ffaa28' },
      { kind: 'honey', x: 2.8, y: 0.0, z: 1.8, label: 'Amber Nectar', color: '#ffbc42' },
      { kind: 'honey', x: -2.4, y: 0.0, z: -1.9, label: 'Clover Syrup', color: '#ffd166' },
      { kind: 'treasure', x: -3.5, y: 0.0, z: 2.3, itemKey: 'pearl_button', label: 'Pearl Button', color: '#f5efe6' },
      { kind: 'treasure', x: 3.4, y: 0.0, z: -0.3, itemKey: 'sea_glass', label: 'Cyan Sea Glass', color: '#50e3d6' },
      { kind: 'treasure', x: -1.1, y: 0.0, z: -3.8, itemKey: 'ruby_marble', label: 'Ruby Marble', color: '#f45b84' },
      { kind: 'treasure', x: 0.9, y: 0.0, z: 3.4, itemKey: 'origami_star', label: 'Origami Star', color: '#c48bff' },
    ],
    seedMemories: [
      { kind: 'system', text: 'First lantern crumb ignited under the brass pipes. The colony woke in peacock light.', author: 'CARAPACE Engine' },
      { kind: 'system', text: 'Rain began singing on the conservatory glass. Honey mirrors shimmered awake.', author: 'Colony Chronicle' },
    ],
    seedGlyphs: [
      { kind: 'food', x: -0.6, y: 0.02, z: 0.8, nx: 0, ny: 1, nz: 0, color: '#ffbe55', author: 'Scout' },
      { kind: 'home', x: 1.1, y: 0.02, z: -0.9, nx: 0, ny: 1, nz: 0, color: '#ff7ea8', author: 'Dreamer' },
      { kind: 'wonder', x: -2.0, y: 0.02, z: 0.1, nx: 0, ny: 1, nz: 0, color: '#8f9bff', author: 'Painter' },
    ],
  },
  {
    id: 'alley',
    name: 'Neon Noodle Alley',
    subtitle: 'Midnight cobalt rain, lantern reflections & singing steam',
    weather: 'neon',
    worldTime: 0.08,
    nestPos: { x: -2.5, y: 0.0, z: -2.0 },
    colors: {
      tileA: '#1b2b50',
      tileB: '#253967',
      tileWarm: '#5c2e60',
      grout: '#0d1428',
      neonA: '#ff42b0',
      neonB: '#24f6e4',
      sun: '#ff96d2',
      fog: '#151833',
    },
    nodes: [
      { kind: 'crumb', x: 1.2, y: 0.0, z: 1.8, label: 'Ramen Pearl', color: '#ffcf70' },
      { kind: 'crumb', x: 2.8, y: 0.0, z: -1.1, label: 'Ginger Spark', color: '#ff8e6e' },
      { kind: 'crumb', x: -0.4, y: 0.0, z: 2.7, label: 'Scallion Lantern', color: '#78f0a4' },
      { kind: 'crumb', x: -1.4, y: 0.0, z: -0.2, label: 'Miso Ember', color: '#ffb85c' },
      { kind: 'crumb', x: 0.6, y: 0.0, z: -2.7, label: 'Lotus Crumb', color: '#ff91cf' },
      { kind: 'honey', x: 0.2, y: 0.0, z: 0.3, label: 'Mirin Mirror Drop', color: '#ff6ec7' },
      { kind: 'honey', x: 2.5, y: 0.0, z: 1.5, label: 'Yuzu Dew', color: '#ffe45e' },
      { kind: 'honey', x: -2.8, y: 0.0, z: 1.9, label: 'Plum Syrup', color: '#c46bff' },
      { kind: 'treasure', x: 3.3, y: 0.0, z: 2.1, itemKey: 'amber_bead', label: 'Amber Bead', color: '#ffae42' },
      { kind: 'treasure', x: 2.1, y: 0.0, z: -3.1, itemKey: 'bottle_jewel', label: 'Soda Cap Crown', color: '#ff6f61' },
      { kind: 'treasure', x: -3.3, y: 0.0, z: 0.5, itemKey: 'brass_thimble', label: 'Brass Thimble', color: '#e6b85c' },
      { kind: 'treasure', x: 0.3, y: 0.0, z: 3.6, itemKey: 'clover_charm', label: 'Emerald Clover', color: '#4fe08a' },
    ],
    seedMemories: [
      { kind: 'system', text: 'A magenta noodle lantern hummed low and painted every wet tile electric orchid.', author: 'CARAPACE Engine' },
    ],
    seedGlyphs: [
      { kind: 'wonder', x: 0.0, y: 0.02, z: 0.0, nx: 0, ny: 1, nz: 0, color: '#4cf8ff', author: 'Painter' },
      { kind: 'food', x: 1.8, y: 0.02, z: 0.9, nx: 0, ny: 1, nz: 0, color: '#ff70c8', author: 'Scout' },
    ],
  },
  {
    id: 'conservatory',
    name: 'Misty Conservatory',
    subtitle: 'Botanical moss stone, glass prisms & floating firefly pollen',
    weather: 'golden',
    worldTime: 0.44,
    nestPos: { x: 0.0, y: 0.0, z: -2.7 },
    colors: {
      tileA: '#1d4d3e',
      tileB: '#2b6a4f',
      tileWarm: '#687f3d',
      grout: '#102921',
      neonA: '#ffcb6b',
      neonB: '#66ffd8',
      sun: '#fff0ad',
      fog: '#193632',
    },
    nodes: [
      { kind: 'crumb', x: -2.1, y: 0.0, z: 1.2, label: 'Pollen Lantern', color: '#ffe57f' },
      { kind: 'crumb', x: 2.2, y: 0.0, z: 1.1, label: 'Fig Seed Ember', color: '#ffab91' },
      { kind: 'crumb', x: -1.1, y: 0.0, z: 2.9, label: 'Dew Biscuit', color: '#a5f8ce' },
      { kind: 'crumb', x: 1.6, y: 0.0, z: -0.9, label: 'Sunlit Grain', color: '#ffd966' },
      { kind: 'crumb', x: -2.9, y: 0.0, z: -1.2, label: 'Orchid Crumb', color: '#e6a8ff' },
      { kind: 'honey', x: 0.0, y: 0.0, z: 1.1, label: 'Botanical Nectar', color: '#ffd147' },
      { kind: 'honey', x: -2.0, y: 0.0, z: -0.5, label: 'Fern Dewdrop', color: '#6fffe9' },
      { kind: 'honey', x: 2.9, y: 0.0, z: 2.2, label: 'Citrus Sap', color: '#ffb652' },
      { kind: 'treasure', x: 3.1, y: 0.0, z: -2.2, itemKey: 'clover_charm', label: 'Emerald Clover', color: '#4fe08a' },
      { kind: 'treasure', x: -3.2, y: 0.0, z: 2.1, itemKey: 'sea_glass', label: 'Cyan Sea Glass', color: '#50e3d6' },
      { kind: 'treasure', x: 1.4, y: 0.0, z: 3.3, itemKey: 'ruby_marble', label: 'Ruby Marble', color: '#f45b84' },
      { kind: 'treasure', x: -1.2, y: 0.0, z: -2.0, itemKey: 'pearl_button', label: 'Pearl Button', color: '#f5efe6' },
    ],
    seedMemories: [
      { kind: 'system', text: 'Prism shafts split morning mist across the moss tiles into seven soft rivers.', author: 'CARAPACE Engine' },
    ],
    seedGlyphs: [
      { kind: 'home', x: 0.2, y: 0.02, z: -1.2, nx: 0, ny: 1, nz: 0, color: '#7dffb3', author: 'Snuggler' },
      { kind: 'wonder', x: -1.4, y: 0.02, z: 0.9, nx: 0, ny: 1, nz: 0, color: '#ffe16b', author: 'Dreamer' },
    ],
  },
];

export const SHELL_PRESETS = [
  { id: 'opal', name: 'Opal Stained Glass', huePrimary: 0.49, hueShift: 0.86, glowIntensity: 0.72, antennaGlow: 0.85 },
  { id: 'copper', name: 'Sunset Copper', huePrimary: 0.06, hueShift: 0.92, glowIntensity: 0.65, antennaGlow: 0.78 },
  { id: 'orchid', name: 'Cyber Orchid', huePrimary: 0.82, hueShift: 0.50, glowIntensity: 0.92, antennaGlow: 1.0 },
  { id: 'monarch', name: 'Monarch Gold', huePrimary: 0.12, hueShift: 0.02, glowIntensity: 0.78, antennaGlow: 0.88 },
  { id: 'emerald', name: 'Moss Aurora', huePrimary: 0.37, hueShift: 0.55, glowIntensity: 0.80, antennaGlow: 0.92 },
  { id: 'nebula', name: 'Nebula Prism', huePrimary: 0.66, hueShift: 0.96, glowIntensity: 0.95, antennaGlow: 1.0 },
];

export function getRoomBlueprint(roomId) {
  return ROOM_BLUEPRINTS.find((r) => r.id === roomId) || ROOM_BLUEPRINTS[0];
}
