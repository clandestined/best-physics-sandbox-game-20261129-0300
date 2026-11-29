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
import { dropWreckingBall, makeWorld, quake, snapshotBuild, stepWorld } from './world.js';
import { makeAnchor, makeBall, makeBeam, makeCart, makeCrate, makeSpring, makeSteelBeam } from './parts.js';
import { spawnChips, spawnDust, spawnRing } from './physics.js';

const STEP = 1 / 60;

/** The budget cost of a staged part, the way the game counts it in play:
 * anchors are free, everything else costs 1. The HUD's "Used" is a cost,
 * not a part count, so the staged scenes must count the same way. */
function stagedPartsUsed(world) {
  let used = 0;
  for (const part of world.parts) {
    if (part.id <= 0) continue;
    if (part.kind !== 'anchor') used += 1;
  }
  return used;
}

/** Sync the HUD with a staged build: count the cost, then snapshot it so
 * Repair is enabled, exactly as if the player had built it and pressed GO.
 * Undo is enabled by the parts themselves (any id > 0 part). */
function syncStagedBuild(world) {
  world.partsUsed = stagedPartsUsed(world);
  snapshotBuild(world);
}

/** Step the world `seconds` forward through its real update loop. */
function runWorld(world, seconds, onBreak) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepWorld(world, STEP, onBreak);
}

/** A tall crate tower for the collapse scene: a brick wall, rows alternating
 * two crates and two offset crates, so every crate rests on at least one
 * below it. Nine rows, so the top reaches the star line before the quake
 * brings it down. (Aligned single columns topple during the settle; the brick
 * pattern is what the Demolition castle already uses to stand.)
 * 17 crates + 1 top beam = 18 parts, exactly the tower budget (18): the
 * old 21-crate tower read "Used: 22" against an 18 budget, a build no
 * player could legally place. The 3-crate rows each lose one outer crate,
 * alternating sides, so the wall keeps its height and the top crate still
 * clears the star line. */
export function buildShotTower(world) {
  const engine = world.engine;
  const baseY = WORLD.groundY;
  const rows = [
    [546, 600],
    [573, 627],
    [600, 654],
    [573, 627],
    [546, 600],
    [573, 627],
    [600, 654],
    [573, 627],
    [600],
  ];
  const crates = [];
  for (let row = 0; row < rows.length; row += 1) {
    for (let col = 0; col < rows[row].length; col += 1) {
      // Player-normal ids (the makers hand them out): the HUD counts Used
      // from id > 0 parts, and Undo needs one. Negative ids here made the
      // shot read "Used: 0" under a 23-part tower.
      const crate = makeCrate(engine, rows[row][col], baseY - 22 - row * 54, 44);
      crates.push(crate);
    }
  }
  const beam = makeBeam(engine, 546, baseY - 490, 654, baseY - 490, 'wood');
  crates.push(beam);
  world.parts.push(...crates);
  return crates;
}

/** Baseline the tower crates' homes for Mayhem: the engine only baselines
 * challenge (negative-id) crates, so with player ids the displacement
 * would read 0 and the collapse shot would lose its Mayhem. Homes are
 * seeded before the quake, so the first step keeps them. */
function seedCrateHomes(world, parts) {
  const homes = new Map();
  for (const part of parts) {
    if (part.kind !== 'crate') continue;
    let x = 0;
    let y = 0;
    for (const p of part.particles) {
      x += p.x;
      y += p.y;
    }
    const n = Math.max(1, part.particles.length);
    homes.set(part.id, { x: x / n, y: y / n });
  }
  world.crateHomes = homes;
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
  const footPin = makeAnchor(engine, 600, baseY);
  world.parts.push(basePin, footPin);
  joints.set(`200,${baseY + 12}`, basePin.particles[0]);
  joints.set(`600,${baseY}`, footPin.particles[0]);
  // A tall launch ramp: the exit sits 160px above the ground on a 35-degree
  // final slope, so the cart leaves it fast and high instead of rolling
  // off a low lip barely above the ground.
  const rampA = beam(200, baseY + 12, 320, baseY + 2);
  const rampB = beam(320, baseY + 2, 440, baseY - 50);
  const rampC = beam(440, baseY - 50, 600, baseY - 160);
  // The leg is steel, not wood: a blue-metallic upright under the lip
  // reads as a different material from the wooden deck at a glance.
  const leg = makeSteelBeam(engine, 600, baseY - 160, 600, baseY, joints.get(`600,${baseY - 160}`), joints.get(`600,${baseY}`));
  joints.set(`600,${baseY - 160}`, leg.particles[0]);
  joints.set(`600,${baseY}`, leg.particles[1]);
  const braceA = beam(320, baseY + 2, 600, baseY);
  const braceB = beam(440, baseY - 50, 600, baseY);
  world.parts.push(rampA, rampB, rampC, leg, braceA, braceB);
  // Two silver spring kickers bracing the ramp to the ground, and one
  // bouncy ball rolling by the ramp: the yard shows three materials
  // (wood deck, steel leg, spring steel) plus a toy in motion.
  const kickPin1 = makeAnchor(engine, 560, baseY);
  const kickPin2 = makeAnchor(engine, 700, baseY);
  world.parts.push(kickPin1, kickPin2);
  const spring1 = makeSpring(engine, 440, baseY - 50, 560, baseY, joints.get(`440,${baseY - 50}`), kickPin1.particles[0]);
  const spring2 = makeSpring(engine, 600, baseY - 160, 700, baseY, joints.get(`600,${baseY - 160}`), kickPin2.particles[0]);
  world.parts.push(spring1, spring2);
  const toyBall = makeBall(engine, 760, 420);
  toyBall.particles[0].restitution = 0.6;
  world.parts.push(toyBall);
  return rampA;
}

/**
 * Stage the named scene and return the world plus the view state (ghost
 * preview, grid) the renderer needs. Any other name stages the cover.
 */
export function stageShot(name, seed = 1) {
  if (name === 'collapse') {
    const world = makeWorld('tower', seed);
    const tower = buildShotTower(world);
    // Homes must be baselined before the quake: with player ids the
    // engine's lazy baseline (negative-id crates only) would skip the
    // tower and its Mayhem would read 0.
    seedCrateHomes(world, tower);
    // No settle: stacked crates sink through each other in this engine
    // (a 6-row stack loses ~130px in 0.5s), so any settle flattens the
    // tower before the quake. Quake at once and catch it 0.35s in: at 0.2s
    // the tower has only just started to lean, at 0.35s crates are
    // separated in the air and the base dust reads, while the tower still
    // reads as a tower instead of a flat pile.
    quake(world);
    // A shockwave ring at the tower base, where the quake hits first.
    spawnRing(world.engine, 600, WORLD.groundY - 10);
    // A few warm ember sparks at the same base, so the quake reads hot:
    // 2 gold + 2 hot coral motes, tiny against the frame, no cold neon.
    // They spawn at t=0 and still read at the 0.35s capture (dust life
    // decays 0.02/step, so ~0.58 remains after 21 steps).
    spawnDust(world.engine, 600, WORLD.groundY - 10, 2, 2, '#ffe066');
    spawnDust(world.engine, 600, WORLD.groundY - 10, 2, 2, '#ff7a4d');
    runWorld(world, 0.35);
    world.bestStars = { tower: 1 };
    syncStagedBuild(world);
    // 16:9 zoom tight on the tower: the full frame is ~75% empty sky
    // left and right, and the tower is a speck as a thumbnail. The rect
    // covers the tower + STAR LINE + the pale sun + the dusty base
    // (x 150..1117, y 104..648), so the tower reads ~1.3x bigger and the
    // base sits ~28px above the bottom edge instead of hard on it.
    return { world, view: { ghost: null, showGrid: false, zoom: { x: 150, y: 104, w: 967, h: 544 } } };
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
    // Drive until the cart reaches the ramp lip while still nose-up, a
    // fraction before the peak: past the lip it pitches nose-down fast
    // (level at x~580, +32 deg by the old peak+10 capture), so the old
    // frame caught it diving instead of launching. Probe: angle -14.6 deg
    // at x=550, -3.5 deg at x=580, +4.8 deg at x=600.
    let minY = Infinity;
    let dustSpawned = false;
    for (let i = 0; i < 480; i += 1) {
      stepWorld(world, STEP, null);
      const hub = world.cart.hub;
      // Seed the motion trail: drawScene runs once in shot mode, so the
      // trail recorded during rendering would be a single point.
      recordTrail(world.cart.id, hub.x, hub.y);
      if (hub.y < minY) minY = hub.y;
      // Tire dust at the rear wheel's contact point, kicked up as the cart
      // leaves the lip. It MUST spawn while the world is still stepping:
      // dust only drifts and fades inside stepWorld, so spawning it after
      // the loop leaves all 14 motes stacked on one pixel. Spawn when the
      // cart reaches the lip (hub.x ~500) and let the remaining steps to
      // the capture point spread it out.
      if (!dustSpawned && hub.x >= 500) {
        const rearWheel = world.cart.wheels[0];
        if (rearWheel && rearWheel.hub) spawnDust(world.engine, rearWheel.hub.x - 14, rearWheel.hub.y + 20, 14, 3, '#cbb693');
        dustSpawned = true;
      }
      if (hub.x >= 555 && hub.y < WORLD.groundY - 150) break;
    }
    syncStagedBuild(world);
    world.bestStars = { yard: 2 };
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
    // Steel for the lower support truss, wood for the top deck: the two
    // materials read at a glance, instead of 95% brown wood.
    const steelBeam = (x1, y1, x2, y2) => {
      const part = makeSteelBeam(engine, x1, y1, x2, y2, joints.get(`${x1},${y1}`), joints.get(`${x2},${y2}`));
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
    const anchorR = makeAnchor(engine, 722, 626);
    world.parts.push(anchorL, anchorR);
    joints.set('428,626', anchorL.particles[0]);
    joints.set('722,626', anchorR.particles[0]);
    const beams = [
      beam(428, 626, 520, 620),
      beam(520, 620, 610, 620),
      steelBeam(428, 626, 500, 672),
      steelBeam(520, 620, 500, 672),
      steelBeam(500, 672, 600, 672),
    ];
    world.parts.push(...beams);
    // Stars already earned on this challenge, so the corner is not always
    // three empty outlines in the staged shots.
    world.bestStars = { bridge: 2 };
    syncStagedBuild(world);
    // Zoom out to the cart and the flag: at 1x the half-built bridge is a
    // thin line across a wide empty frame, and the old 520px rect cut the
    // cart (x 300) and the FINISH flag (x 1080) out of frame, so the
    // objective only read in the goal text. The rect spans 230..1140:
    // the cart's left wheel (left edge x 254) sits inside with margin,
    // the flag (x 1080..1124) stays in frame, and the deck still fills
    // a third of the width.
    // The rect is exactly 16:9 (910x512) with its bottom bound at y=720:
    // the camera scales it to fill the 1280x720 canvas with no letterbox,
    // so nothing below the world shows. The previous 910x320 rect (2.84:1)
    // left a 135px band under the zoomed content where the sky gradient's
    // bottom colour (#f2b25c) showed as a bright strip under the cliffs.
    const view = {
      showGrid: true,
      ghost: { x1: 610, y1: 620, x2: 722, y2: 626, width: 7, valid: true },
      zoom: { x: 230, y: 208, w: 910, h: 512 },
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
  // more so the ball is inside the castle and debris is in the air.
  // The top-drop trigger fires only ~7/10 runs (wind chaos: the top row
  // sometimes stays up while the midsection is already scattered, drop
  // 57-60px). Mayhem is the honest backup: it is already 200+ when the
  // castle first comes apart, so the capture fires in every run — and
  // the frame is mid-collapse (Mayhem 200+), not the moment of impact.
  // The fix-r5 steel X-braces are gone: the giant red X read as a
  // CANCEL/WRONG icon in thumbnails, not as bracing, and the staged
  // 0.8x brace strain was faked for the render. The castle stands on
  // its own crates now, as in db337ca.
  const startTop = world.castleStartTop;
  let framesSinceHit = -1;
  for (let i = 0; i < 600; i += 1) {
    stepWorld(world, STEP, null);
    const bp = wreckBall.particles[0];
    recordTrail(wreckBall.id, bp.x, bp.y);
    if (framesSinceHit < 0 && (world.castleTop > startTop + 60 || world.mayhem > 200)) {
      framesSinceHit = 0;
      // Impact dust + wood chips at the ball-crate contact point, so the
      // hit reads as a hit instead of a gentle touch: the burst is 12
      // frames old at capture (life ~0.76), still clearly visible.
      // A shockwave ring marks the same instant.
      spawnDust(world.engine, bp.x, bp.y, 24, 3, '#d8c49a');
      spawnChips(world.engine, bp.x, bp.y, 10, '#a4713a');
      spawnRing(world.engine, bp.x, bp.y);
      // Warm ember sparks at the same hit: 2 gold + 2 hot coral motes,
      // so the impact reads hot without any cold neon.
      spawnDust(world.engine, bp.x, bp.y, 2, 2, '#ffe066');
      spawnDust(world.engine, bp.x, bp.y, 2, 2, '#ff7a4d');
    } else if (framesSinceHit >= 0) {
      framesSinceHit += 1;
      if (framesSinceHit >= 12) break;
    }
  }
  world.partsUsed = world.parts.filter((p) => p.id > 0).length;
  world.bestStars = { demo: 2 };
  // Zoom to the ball and the castle: the full frame is >55% empty sky on
  // the left, and the ball is a speck at 1x. The rect is 16:9
  // (800x450): it plants the whole castle mound (x 745..1015, base
  // y 620) in frame with ground to spare below it, and the castle top
  // (y ~318) with headroom for flying crates. The crane pivot (y 90)
  // stays out of frame — the cable enters from the top edge, as before.
  return { world, view: { ghost: null, showGrid: false, zoom: { x: 520, y: 200, w: 800, h: 450 } } };
}
