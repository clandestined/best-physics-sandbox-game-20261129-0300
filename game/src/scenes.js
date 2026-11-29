// Tumbleyard — screenshot scenes. Each one stages a real game forward from a
// fresh world for a fixed number of steps, so the frame is what a short game
// really looks like: the same scene always stages the same way (the world's
// seeded random numbers drive every choice the staging makes).
//
// ?shot=cover    the bridge challenge, cart mid-crossing on a truss bridge
// ?shot=collapse the sky tower, mid-collapse after a quake
// ?shot=flight   the cart launched off a ramp, mid-air
// ?shot=build    the bridge half-built, ghost beam and grid showing

import { CHALLENGES, WORLD } from './config.js';
import { makeWorld, quake, stepWorld } from './world.js';
import { makeAnchor, makeBeam, makeCart, makeCrate } from './parts.js';

const STEP = 1 / 60;

/** Step the world `seconds` forward through its real update loop. */
function runWorld(world, seconds, onBreak) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepWorld(world, STEP, onBreak);
}

/** A truss bridge across the chasm: deck on top, truss hanging below, 9 beams.
 * The deck is pinned to the cliffs with anchor pins set just inside the rock,
 * so its ends cannot slip off the edge; the deck sits flush with the cliff
 * tops, so the cart rolls straight on. Beams that meet share one joint
 * particle, so the truss carries load instead of falling apart. Every bay
 * is triangulated (a bay without a diagonal shears like a parallelogram),
 * which is what keeps the deck from sagging under the cart. */
export function buildTrussBridge(world) {
  const engine = world.engine;
  const joints = new Map();
  const beam = (x1, y1, x2, y2) => {
    const part = makeBeam(engine, x1, y1, x2, y2, 'wood', joints.get(`${x1},${y1}`), joints.get(`${x2},${y2}`));
    joints.set(`${x1},${y1}`, part.particles[0]);
    joints.set(`${x2},${y2}`, part.particles[1]);
    return part;
  };
  // Anchor pins, set just inside the cliff faces: they never move.
  const anchorL = makeAnchor(engine, 428, 626);
  anchorL.id = -810;
  const anchorR = makeAnchor(engine, 722, 626);
  anchorR.id = -811;
  joints.set('428,626', anchorL.particles[0]);
  joints.set('722,626', anchorR.particles[0]);
  world.parts.push(anchorL, anchorR);
  const beams = [
    // Deck (3), flush with the cliff tops.
    beam(428, 626, 520, 620),
    beam(520, 620, 610, 620),
    beam(610, 620, 722, 626),
    // Lower chord (1).
    beam(500, 672, 600, 672),
    // Verticals (2).
    beam(520, 620, 500, 672),
    beam(610, 620, 600, 672),
    // Diagonals (3): one per bay, so no bay can shear.
    beam(428, 626, 500, 672),
    beam(500, 672, 610, 620),
    beam(600, 672, 722, 626),
  ];
  for (const part of beams) part.id = -800 - beams.indexOf(part);
  world.parts.push(...beams);
  return beams;
}

/** A tall crate tower for the collapse scene: a tapered stack, every crate
 * resting on two below it. */
export function buildShotTower(world) {
  const engine = world.engine;
  const baseY = WORLD.groundY;
  const rows = [
    [546, 600, 654],
    [573, 627],
    [573, 627],
    [573, 627],
    [600],
  ];
  const crates = [];
  for (let row = 0; row < rows.length; row += 1) {
    for (let col = 0; col < rows[row].length; col += 1) {
      const crate = makeCrate(engine, rows[row][col], baseY - 22 - row * 54, 44);
      crate.id = -900 - row * 10 - col;
      crates.push(crate);
    }
  }
  const beam = makeBeam(engine, 546, baseY - 274, 654, baseY - 274, 'wood');
  beam.id = -950;
  crates.push(beam);
  world.parts.push(...crates);
  return crates;
}

/** A launch ramp for the flight scene: a curved truss the cart can climb.
 * The ramp rises in three beams of increasing slope (6, 20, 29 degrees), so
 * the wheel rolls onto it like a skate ramp instead of meeting a wedge: a
 * single steep beam starts as a wall the wheel slides under. Two braces and
 * a leg triangulate every bay, and both feet are anchor pins, so the truss
 * cannot fold flat under the cart. */
export function buildShotRamp(world) {
  const engine = world.engine;
  const joints = new Map();
  const beam = (x1, y1, x2, y2) => {
    const part = makeBeam(engine, x1, y1, x2, y2, 'wood', joints.get(`${x1},${y1}`), joints.get(`${x2},${y2}`));
    joints.set(`${x1},${y1}`, part.particles[0]);
    joints.set(`${x2},${y2}`, part.particles[1]);
    return part;
  };
  const baseY = WORLD.groundY;
  const basePin = makeAnchor(engine, 200, baseY + 12);
  basePin.id = -963;
  const footPin = makeAnchor(engine, 480, baseY);
  footPin.id = -964;
  world.parts.push(basePin, footPin);
  joints.set(`200,${baseY + 12}`, basePin.particles[0]);
  joints.set(`480,${baseY}`, footPin.particles[0]);
  const rampA = beam(200, baseY + 12, 300, baseY + 2);
  const rampB = beam(300, baseY + 2, 400, baseY - 35);
  const rampC = beam(400, baseY - 35, 480, baseY - 80);
  const leg = beam(480, baseY - 80, 480, baseY);
  const braceA = beam(300, baseY + 2, 480, baseY);
  const braceB = beam(400, baseY - 35, 480, baseY);
  rampA.id = -960;
  rampB.id = -961;
  rampC.id = -962;
  leg.id = -965;
  braceA.id = -966;
  braceB.id = -967;
  world.parts.push(rampA, rampB, rampC, leg, braceA, braceB);
  return rampA;
}

/**
 * Stage the named scene and return the world plus the view state (ghost
 * preview, grid) the renderer needs. Any other name stages the cover.
 */
export function stageShot(name, seed = 1) {
  if (name === 'collapse') {
    const world = makeWorld('tower', seed);
    buildShotTower(world);
    runWorld(world, 0.5);
    quake(world);
    // Catch the tower mid-fall, crates still in the air, not yet a flat pile.
    runWorld(world, 0.6);
    world.partsUsed = world.parts.length;
    return { world, view: { ghost: null, showGrid: false } };
  }
  if (name === 'flight') {
    // A tower world is an empty ground: no yard props, so the cart we place
    // here is the only cart in the engine (two carts in one spot explode).
    const world = makeWorld('tower', seed);
    world.challengeId = 'yard';
    world.challenge = CHALLENGES.yard;
    world.message = 'Drive up the ramp and fly!';
    world.messageTimer = 6;
    buildShotRamp(world);
    world.cart = makeCart(world.engine, 130, 560);
    world.driving = true;
    // Drive until the cart is airborne past the ramp's end, or give up at 6 seconds.
    for (let i = 0; i < 360; i += 1) {
      stepWorld(world, STEP, null);
      const hub = world.cart.hub;
      if (hub.x > 500 && hub.y < WORLD.groundY - 70) break;
    }
    world.partsUsed = world.parts.length;
    return { world, view: { ghost: null, showGrid: false } };
  }
  if (name === 'build') {
    const world = makeWorld('bridge', seed);
    const engine = world.engine;
    const joints = new Map();
    const beam = (x1, y1, x2, y2) => {
      const part = makeBeam(engine, x1, y1, x2, y2, 'wood', joints.get(`${x1},${y1}`), joints.get(`${x2},${y2}`));
      joints.set(`${x1},${y1}`, part.particles[0]);
      joints.set(`${x2},${y2}`, part.particles[1]);
      return part;
    };
    const beams = [
      beam(428, 626, 520, 620),
      beam(520, 620, 610, 620),
      beam(428, 626, 500, 672),
      beam(520, 620, 500, 672),
      beam(500, 672, 600, 672),
    ];
    for (const beam of beams) beam.id = -970 - beams.indexOf(beam);
    world.parts.push(...beams);
    runWorld(world, 0.4);
    world.partsUsed = world.parts.length;
    const view = {
      showGrid: true,
      ghost: { x1: 610, y1: 620, x2: 722, y2: 626, width: 7, valid: true },
    };
    return { world, view };
  }
  // Cover: the bridge, cart mid-crossing.
  const world = makeWorld('bridge', seed);
  buildTrussBridge(world);
  world.driving = true;
  for (let i = 0; i < 420; i += 1) {
    stepWorld(world, STEP, null);
    const hub = world.cart.hub;
    if (hub.x > 520 && hub.x < 640) break;
  }
  world.partsUsed = world.parts.length;
  return { world, view: { ghost: null, showGrid: false } };
}
