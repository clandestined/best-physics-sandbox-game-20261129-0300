// Tumbleyard — the world: terrain, challenges, scoring and win checks.
// One job: what is in the yard, which challenge is running, and whether the
// player has beaten it. The engine (physics.js) only steps what is here.

import { CHALLENGES, WORLD } from './config.js';
import { makeRng } from './random.js';
import { makeEngine, makeStaticBox, makeStaticCircle, spawnDust, stepEngine } from './physics.js';
import {
  makeAnchor, makeBall, makeBeam, makeCart, makeCrate, makeWreckingBall, makeWheel,
  newPartId, resetPartIds,
} from './parts.js';

/** A fresh world for challenge `challengeId`, staged from `seed`. */
export function makeWorld(challengeId, seed = 1) {
  resetPartIds();
  const engine = makeEngine();
  const rng = makeRng(seed);
  const world = {
    engine,
    rng,
    challengeId,
    challenge: CHALLENGES[challengeId] || CHALLENGES.yard,
    parts: [],
    statics: engine.statics,
    cart: null,
    flag: null,
    castleTop: 0,
    castleStartTop: 0,
    ballsLeft: 0,
    ballsUsed: 0,
    partsUsed: 0,
    score: 0,
    mayhem: 0,
    breaks: 0,
    stars: 0,
    won: false,
    winTimer: 0,
    time: 0,
    paused: false,
    driving: false,
    wind: 0,
    windTarget: 0,
    message: '',
    messageTimer: 0,
    bestStars: loadBestStars(),
  };
  buildTerrain(world);
  buildChallenge(world);
  return world;
}

function loadBestStars() {
  try {
    return JSON.parse(window.localStorage.getItem('tumbleyard-stars') || '{}');
  } catch {
    return {};
  }
}

export function saveBestStars(world) {
  try {
    window.localStorage.setItem('tumbleyard-stars', JSON.stringify(world.bestStars));
  } catch {
    // Storage is a nicety, never a requirement.
  }
}

/** Ground, cliffs and hills for the running challenge. */
export function buildTerrain(world) {
  const { engine } = world;
  const id = world.challengeId;
  engine.statics.length = 0;
  if (id === 'bridge') {
    // Two cliffs with a chasm between them; falling in ends the cart's run.
    engine.statics.push(makeStaticBox(-40, WORLD.groundY, 470, 140));
    engine.statics.push(makeStaticBox(720, WORLD.groundY, 600, 140));
    engine.statics.push(makeStaticBox(430, 700, 290, 60));
  } else if (id === 'demo') {
    engine.statics.push(makeStaticBox(-40, WORLD.groundY, 1320, 140));
    engine.statics.push(makeStaticCircle(880, 660, 90));
  } else {
    engine.statics.push(makeStaticBox(-40, WORLD.groundY, 1360, 140));
  }
}

/** The props each challenge starts with (cart, flag, castle, starter pile). */
export function buildChallenge(world) {
  const { engine, rng } = world;
  const id = world.challengeId;
  world.parts = [];
  world.cart = null;
  if (id === 'bridge') {
    world.cart = makeCart(engine, 300, 560);
    world.flag = { x: 1080, y: WORLD.groundY };
    world.message = 'Build a bridge, then press GO and drive across!';
    world.messageTimer = 6;
  } else if (id === 'tower') {
    world.message = 'Reach the star line and hold it for 3 seconds.';
    world.messageTimer = 6;
  } else if (id === 'demo') {
    world.ballsLeft = 3;
    buildCastle(world);
    world.message = 'Drop a wrecking ball from the crane. Three balls, one castle.';
    world.messageTimer = 6;
  } else {
    // The free yard opens with a small tower and a ramp, so it never looks empty.
    // Crates sit on a 54px pitch: a 44px crate plus the 10px its corners need
    // to rest on the crate below without their collision radii overlapping.
    const baseY = WORLD.groundY;
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3 - row; col += 1) {
        const crate = makeCrate(engine, 950 + col * 54 + row * 27, baseY - 22 - row * 54, 44);
        crate.id = -200 - row * 10 - col;
        world.parts.push(crate);
      }
    }
    const rampPin = makeAnchor(engine, 180, baseY + 12);
    rampPin.id = -303;
    world.parts.push(rampPin);
    const rampA = makeBeam(engine, 180, baseY + 12, 330, baseY - 130, 'wood', rampPin.particles[0]);
    rampA.id = -300;
    const rampB = makeBeam(engine, 330, baseY - 130, 330, baseY, 'wood');
    rampB.id = -301;
    world.parts.push(rampA, rampB);
    const wheel = makeWheel(engine, 240, 420, 24, false);
    wheel.id = -302;
    world.parts.push(wheel);
    world.cart = makeCart(engine, 120, 560);
    world.message = 'Free yard: build anything, then shake it apart.';
    world.messageTimer = 6;
  }
  void rng;
}

/** The demolition castle: stacked crates and beams on the hill. */
export function buildCastle(world) {
  const { engine } = world;
  const cx = 880;
  const baseY = 572;
  const castle = [];
  const rows = [
    [cx - 81, cx - 27, cx + 27, cx + 81],
    [cx - 54, cx, cx + 54],
    [cx - 54, cx, cx + 54],
    [cx - 27, cx + 27],
  ];
  for (let row = 0; row < rows.length; row += 1) {
    for (let col = 0; col < rows[row].length; col += 1) {
      const crate = makeCrate(engine, rows[row][col], baseY - 22 - row * 54, 44);
      crate.id = -400 - row * 10 - col;
      castle.push(crate);
    }
  }
  for (let i = 0; i < 3; i += 1) {
    const beam = makeBeam(engine, cx - 92 + i * 30, baseY - 222, cx - 62 + i * 30, baseY - 222, 'wood');
    beam.id = -500 - i;
    castle.push(beam);
  }
  world.parts.push(...castle);
  world.castleStartTop = castleTopY(world);
  world.castleTop = world.castleStartTop;
}

/** The highest crate top still standing, as a height above the ground. */
export function castleTopY(world) {
  let top = WORLD.groundY;
  for (const part of world.parts) {
    if (part.kind !== 'crate') continue;
    for (const p of part.particles) top = Math.min(top, p.y);
  }
  return top;
}

/** Remove the player's own parts (challenge structures stay). */
export function clearPlayerParts(world) {
  const { engine } = world;
  const kept = [];
  for (const part of world.parts) {
    if (part.id > 0) {
      for (const p of part.particles) engine.particles = engine.particles.filter((q) => q !== p);
      for (const c of part.constraints) engine.constraints = engine.constraints.filter((q) => q !== c);
    } else kept.push(part);
  }
  world.parts = kept;
  world.partsUsed = 0;
  if (world.cart) {
    // The cart is rebuilt fresh on clear, back at its start.
    const { cart } = world;
    for (const p of cart.particles) engine.particles = engine.particles.filter((q) => q !== p);
    for (const c of cart.constraints) engine.constraints = engine.constraints.filter((q) => q !== c);
    for (const wheel of cart.wheels) {
      for (const p of wheel.particles) engine.particles = engine.particles.filter((q) => q !== p);
      for (const c of wheel.constraints) engine.constraints = engine.constraints.filter((q) => q !== c);
    }
    world.cart = makeCart(engine, world.challengeId === 'yard' ? 120 : 300, 560);
  }
}

/** A quake: shake the ground, rattle every loose part. */
export function quake(world) {
  const { engine } = world;
  engine.shake = 16;
  for (const p of engine.particles) {
    if (p.invMass === 0) continue;
    p.px -= (Math.random() - 0.5) * 6;
    p.py -= Math.random() * 3;
  }
  spawnDust(engine, 640, WORLD.groundY, 40, 6, '#cbb693');
}

/** Drop a boulder from the sky at a random x. */
export function dropBoulder(world) {
  const x = 120 + Math.random() * 1040;
  const ball = makeBall(world.engine, x, 60, 26);
  ball.particles[0].invMass = 1 / 4;
  ball.id = -600 - world.ballsUsed;
  world.parts.push(ball);
  world.ballsUsed += 1;
  return ball;
}

/** Drop a wrecking ball from the crane in the demolition challenge. */
export function dropWreckingBall(world) {
  if (world.ballsLeft <= 0) return null;
  world.ballsLeft -= 1;
  const dropX = 620 + Math.random() * 120;
  const { rope, ball } = makeWreckingBall(world.engine, 700, 90, dropX);
  rope.id = -700 - world.ballsLeft;
  ball.id = -710 - world.ballsLeft;
  world.parts.push(rope, ball);
  return ball;
}

/** Award stars for a won challenge and remember the best. */
export function awardStars(world, stars) {
  world.stars = Math.max(world.stars, stars);
  const best = world.bestStars[world.challengeId] || 0;
  if (stars > best) {
    world.bestStars[world.challengeId] = stars;
    saveBestStars(world);
  }
}

/** Step the world one frame: engine, driving, wind, win checks. */
export function stepWorld(world, dt, onBreak) {
  const { engine } = world;
  if (world.paused) return 0;
  world.time += dt;
  // Wind gusts: wander toward a new target every few seconds.
  if (world.time % 4 < dt) world.windTarget = (Math.random() - 0.5) * 0.5;
  engine.wind += (world.windTarget - engine.wind) * 0.02;
  if (world.challengeId === 'tower') engine.wind = world.windTarget;
  // The cart drives when the player pressed GO: a steady push on the
  // chassis AND the wheels, capped at cruising speed. The wheels are passive
  // rollers — the ground spins them, which keeps the cart stable instead of
  // flipping it. The push must reach the wheels, not just the chassis: on a
  // slope the chassis alone cannot drag the wheels up, and the cart rolls
  // back down. The push is strong enough to climb a 25-degree ramp.
  if (world.driving && world.cart) {
    const hub = world.cart.hub;
    const speed = hub.x - hub.px;
    if (speed < 3.0) {
      for (const p of world.cart.particles) p.px -= 0.55;
      for (const wheel of world.cart.wheels) {
        for (const p of wheel.particles) p.px -= 0.55;
      }
    }
  }
  const breaks = stepEngine(engine, dt, WORLD.gravity, onBreak);
  world.breaks += breaks;
  world.mayhem += breaks * 25;
  checkWin(world, dt);
  if (world.messageTimer > 0) world.messageTimer -= dt;
  return breaks;
}

/** Win conditions per challenge, checked every frame. */
export function checkWin(world, dt) {
  if (world.won) return;
  const id = world.challengeId;
  if (id === 'bridge' && world.cart && world.flag) {
    const hub = world.cart.hub;
    if (hub.x > world.flag.x - 60 && hub.y > WORLD.groundY - 90) {
      world.won = true;
      const used = Math.max(1, world.partsUsed);
      awardStars(world, used <= 8 ? 3 : used <= 11 ? 2 : 1);
      world.message = `Bridge crossed with ${used} parts!`;
      world.messageTimer = 8;
    }
    if (hub.y > WORLD.groundY + 160) {
      world.driving = false;
      world.message = 'The cart fell in the chasm. Rebuild and try again!';
      world.messageTimer = 5;
    }
  } else if (id === 'tower') {
    const line = world.challenge.starLineY;
    let above = false;
    for (const part of world.parts) {
      if (part.id <= 0) continue;
      for (const p of part.particles) {
        if (p.y < line) { above = true; break; }
      }
      if (above) break;
    }
    if (above) {
      world.winTimer += dt;
      if (world.winTimer >= world.challenge.holdSeconds) {
        world.won = true;
        awardStars(world, world.partsUsed <= 10 ? 3 : world.partsUsed <= 14 ? 2 : 1);
        world.message = 'Tower held above the star line!';
        world.messageTimer = 8;
      }
    } else world.winTimer = 0;
  } else if (id === 'demo') {
    world.castleTop = castleTopY(world);
    const startHeight = WORLD.groundY - world.castleStartTop;
    const nowHeight = WORLD.groundY - world.castleTop;
    if (world.ballsUsed > 0 && nowHeight < startHeight * 0.5) {
      world.won = true;
      awardStars(world, world.ballsLeft === 2 ? 3 : world.ballsLeft === 1 ? 2 : 1);
      world.message = 'Castle flattened!';
      world.messageTimer = 8;
    } else if (world.ballsLeft === 0 && world.ballsUsed >= 3 && world.time > 4) {
      world.message = 'Out of balls — the castle still stands. Reset to try again.';
      world.messageTimer = 6;
    }
  }
}

/** The budget left for the running challenge (Infinity in the free yard). */
export function budgetLeft(world) {
  const budget = world.challenge.budget;
  if (budget === Infinity) return Infinity;
  return Math.max(0, budget - world.partsUsed);
}

/** Find the nearest particle within `radius` of (x, y), for snapping. */
export function nearestParticle(world, x, y, radius) {
  let best = null;
  let bestDist = radius;
  for (const p of world.engine.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/** The part a point belongs to (for the eraser), or null. */
export function partAt(world, x, y) {
  for (let i = world.parts.length - 1; i >= 0; i -= 1) {
    const part = world.parts[i];
    if (part.id <= 0) continue;
    for (const p of part.particles) {
      if (Math.hypot(p.x - x, p.y - y) < p.radius + 10) return part;
    }
    for (const c of part.constraints) {
      if (c.broken) continue;
      if (distanceToSegment(x, y, c.a.x, c.a.y, c.b.x, c.b.y) < 12) return part;
    }
  }
  return null;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export { newPartId };
