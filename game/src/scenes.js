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
import { recordTrail } from './render.js';
import { dropWreckingBall, makeWorld, quake, stepWorld } from './world.js';
import { makeAnchor, makeBeam, makeCart, makeCrate } from './parts.js';

const STEP = 1 / 60;

/** Step the world `seconds` forward through its real update loop. */
function runWorld(world, seconds, onBreak) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepWorld(world, STEP, onBreak);
}

/** A tall crate tower for the collapse scene: a brick wall, rows alternating
 * three crates and two offset crates, so every crate rests on two below it.
 * Nine rows, so the top reaches the star line before the quake brings it
 * down. (Aligned single columns topple during the settle; the brick
 * pattern is what the Demolition castle already uses to stand.) */
export function buildShotTower(world) {
  const engine = world.engine;
  const baseY = WORLD.groundY;
  const rows = [
    [546, 600, 654],
    [573, 627],
    [546, 600, 654],
    [573, 627],
    [546, 600, 654],
    [573, 627],
    [546, 600, 654],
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
  const beam = makeBeam(engine, 546, baseY - 490, 654, baseY - 490, 'wood');
  beam.id = -950;
  crates.push(beam);
  world.parts.push(...crates);
  return crates;
}

/** A launch ramp for the flight scene: a curved truss the cart can climb.
 * The ramp rises in three beams of increasing slope (5, 21, 28 degrees), so
 * the wheel rolls onto it like a skate ramp instead of meeting a wedge: a
 * single steep beam starts as a wall the wheel slides under. Two braces and
 * a leg triangulate every bay, and both feet are anchor pins, so the truss
 * cannot fold flat under the cart. The exit sits 110px above the ground, so
 * the cart leaves it truly airborne. */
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
  const footPin = makeAnchor(engine, 600, baseY);
  footPin.id = -964;
  world.parts.push(basePin, footPin);
  joints.set(`200,${baseY + 12}`, basePin.particles[0]);
  joints.set(`600,${baseY}`, footPin.particles[0]);
  // A tall launch ramp: the exit sits 160px above the ground on a 35-degree
  // final slope, so the cart leaves it fast and high instead of rolling
  // off a low lip barely above the ground.
  const rampA = beam(200, baseY + 12, 320, baseY + 2);
  const rampB = beam(320, baseY + 2, 440, baseY - 50);
  const rampC = beam(440, baseY - 50, 600, baseY - 160);
  const leg = beam(600, baseY - 160, 600, baseY);
  const braceA = beam(320, baseY + 2, 600, baseY);
  const braceB = beam(440, baseY - 50, 600, baseY);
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
    // No settle: stacked crates sink through each other in this engine
    // (a 6-row stack loses ~130px in 0.5s), so any settle flattens the
    // tower before the quake. Quake at once and catch it 0.2s in, while
    // the tower is still tall and crates are mid-air.
    quake(world);
    runWorld(world, 0.2);
    world.partsUsed = world.parts.filter((p) => p.id > 0).length;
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
    // A long run-up so the cart is at full speed when it hits the ramp.
    world.cart = makeCart(world.engine, 60, 560);
    world.driving = true;
    // Drive until the cart is past its highest point, so the frame catches
    // it truly airborne with the motion trail behind it. The cart leaves
    // the ramp around x=600 and peaks near x=617, well clear of the ramp,
    // so track the peak from the start: gating on x>520 missed the real
    // peak and caught the cart already descending past the ramp exit.
    // Stop just 10px past the peak, while the cart is at its highest.
    let minY = Infinity;
    for (let i = 0; i < 480; i += 1) {
      stepWorld(world, STEP, null);
      const hub = world.cart.hub;
      // Seed the motion trail: drawScene runs once in shot mode, so the
      // trail recorded during rendering would be a single point.
      recordTrail(world.cart.id, hub.x, hub.y);
      if (hub.y < minY) minY = hub.y;
      if (minY < WORLD.groundY - 150 && hub.y > minY + 10) break;
    }
    world.partsUsed = world.parts.filter((p) => p.id > 0).length;
    // Zoom to the ramp and the flight arc: the full frame is mostly empty
    // ground and sky, and the cart is a speck at 1x.
    return { world, view: { ghost: null, showGrid: false, zoom: { x: 280, y: 270, w: 800, h: 450 } } };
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
    // Anchor pins at both cliff edges, as the finished bridge has. The
    // left pin holds the deck's end; the right pin is where the ghost
    // beam will land. No settle: a half-built deck is a cantilever on one
    // pin, and pin joints cannot resist rotation, so under gravity it
    // drapes into the chasm within 0.4s. The shot is captured the moment
    // the beams are placed, as the player sees them.
    const anchorL = makeAnchor(engine, 428, 626);
    anchorL.id = -971;
    const anchorR = makeAnchor(engine, 722, 626);
    anchorR.id = -972;
    world.parts.push(anchorL, anchorR);
    joints.set('428,626', anchorL.particles[0]);
    joints.set('722,626', anchorR.particles[0]);
    const beams = [
      beam(428, 626, 520, 620),
      beam(520, 620, 610, 620),
      beam(428, 626, 500, 672),
      beam(520, 620, 500, 672),
      beam(500, 672, 600, 672),
    ];
    for (const beam of beams) beam.id = -970 - beams.indexOf(beam);
    world.parts.push(...beams);
    world.partsUsed = world.parts.filter((p) => p.id > 0).length;
    // Zoom to the deck and the chasm: at 1x the half-built bridge is a
    // thin line across a wide empty frame.
    const view = {
      showGrid: true,
      ghost: { x1: 610, y1: 620, x2: 722, y2: 626, width: 7, valid: true },
      zoom: { x: 380, y: 428, w: 520, h: 292 },
    };
    return { world, view };
  }
  // Cover: the demolition, wrecking ball mid-swing smashing the castle —
  // the most dramatic frame the game can show: built parts in motion, a
  // structure mid-collapse, the toolbar and the HUD all in one frame.
  const world = makeWorld('demo', seed);
  world.message = 'Drop a wrecking ball from the crane. Three balls, one castle.';
  world.messageTimer = 6;
  const wreckBall = dropWreckingBall(world, 700);
  // Step until the castle first gives way (its top drops), then a touch
  // more so the ball is inside the castle and debris is in the air. The
  // ball topples crates rather than snapping beams, so mayhem stays 0.
  const startTop = world.castleStartTop;
  let framesSinceHit = -1;
  for (let i = 0; i < 600; i += 1) {
    stepWorld(world, STEP, null);
    const bp = wreckBall.particles[0];
    recordTrail(wreckBall.id, bp.x, bp.y);
    if (framesSinceHit < 0 && world.castleTop > startTop + 60) framesSinceHit = 0;
    else if (framesSinceHit >= 0) {
      framesSinceHit += 1;
      if (framesSinceHit >= 9) break;
    }
  }
  world.partsUsed = world.parts.filter((p) => p.id > 0).length;
  // Zoom to the ball and the castle: the full frame is >55% empty sky on
  // the left, and the ball is a speck at 1x.
  return { world, view: { ghost: null, showGrid: false, zoom: { x: 600, y: 300, w: 600, h: 337 } } };
}
