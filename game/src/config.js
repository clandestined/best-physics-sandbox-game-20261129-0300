// Tumbleyard — configuration: world size, materials, parts, challenges.
// One job: every tunable number lives here, so the rest of the code reads plainly.

export const WORLD = {
  width: 1280,
  height: 720,
  groundY: 620,
  gravity: 0.8,
  airDrag: 0.999,
  substeps: 2,
  iterations: 20,
  maxBeamLength: 240,
  minBeamLength: 24,
  gridSize: 10,
  snapRadius: 16,
};

export const MATERIALS = {
  wood: {
    label: 'Wood',
    color: '#b07a3f',
    dark: '#7d5527',
    light: '#d9a55e',
    density: 1.0,
    stiffness: 1.0,
    breakStrain: 0.12,
    friction: 0.6,
  },
  steel: {
    label: 'Steel',
    color: '#7e8ea3',
    dark: '#4c5a6e',
    light: '#aebccd',
    density: 2.6,
    stiffness: 1.0,
    breakStrain: 0.22,
    friction: 0.35,
  },
  rope: {
    label: 'Rope',
    color: '#c9a86a',
    dark: '#8f7442',
    light: '#e8cf96',
    density: 0.25,
    stiffness: 0.9,
    breakStrain: 0.28,
    friction: 0.4,
  },
  rubber: {
    label: 'Rubber',
    color: '#3a3f46',
    dark: '#23262b',
    light: '#5a616c',
    density: 0.9,
    stiffness: 1.0,
    breakStrain: 0.5,
    friction: 0.9,
  },
  spring: {
    label: 'Spring',
    color: '#c7cdd6',
    dark: '#8b939f',
    light: '#e8ecf1',
    density: 0.5,
    stiffness: 0.12,
    breakStrain: 0.9,
    friction: 0.3,
  },
};

// The build toolbar, in order. key = keyboard shortcut, cost = parts budget.
export const TOOLS = [
  { id: 'beam', label: 'Wood beam', key: '1', cost: 1, material: 'wood', hint: 'Drag to lay a beam' },
  { id: 'steel', label: 'Steel beam', key: '2', cost: 1, material: 'steel', hint: 'Drag to lay a strong beam' },
  { id: 'plank', label: 'Plank', key: '3', cost: 1, material: 'wood', hint: 'Drag to lay a wide plank' },
  { id: 'wheel', label: 'Wheel', key: '4', cost: 1, material: 'rubber', hint: 'Click to drop a wheel' },
  { id: 'ball', label: 'Ball', key: '5', cost: 1, material: 'rubber', hint: 'Click to drop a ball' },
  { id: 'crate', label: 'Crate', key: '6', cost: 1, material: 'wood', hint: 'Click to drop a crate' },
  { id: 'rope', label: 'Rope', key: '7', cost: 1, material: 'rope', hint: 'Drag to hang a rope' },
  { id: 'spring', label: 'Spring', key: '8', cost: 1, material: 'spring', hint: 'Drag to fit a spring' },
  { id: 'anchor', label: 'Anchor pin', key: '9', cost: 0, material: 'steel', hint: 'Click to pin a point in the air' },
  { id: 'erase', label: 'Eraser', key: '0', cost: 0, material: 'steel', hint: 'Click a part to remove it' },
];

export const CHALLENGES = {
  yard: {
    id: 'yard',
    name: 'Free Yard',
    goal: 'Build anything. Quake it, drop boulders on it, see what survives.',
    budget: Infinity,
  },
  bridge: {
    id: 'bridge',
    name: 'Gap Bridge',
    goal: 'Span the chasm and drive the cart to the flag. 14 parts, no more.',
    budget: 14,
    chasm: { left: 430, right: 720, top: 620, bottom: 720 },
    cartStart: { x: 300, y: 560 },
    flag: { x: 1080, y: 620 },
  },
  tower: {
    id: 'tower',
    name: 'Sky Tower',
    goal: 'Build a tower that reaches the star line and holds for 3 seconds. Mind the wind.',
    budget: 18,
    starLineY: 170,
    holdSeconds: 3,
  },
  demo: {
    id: 'demo',
    name: 'Demolition',
    goal: 'Three wrecking balls. Bring the castle below half its height.',
    budget: 0,
    balls: 3,
    castle: { x: 880, y: 620 },
  },
};

export const SOUNDS = {
  masterVolume: 0.5,
};
