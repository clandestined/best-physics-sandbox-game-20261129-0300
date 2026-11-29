// Tumbleyard — the parts a player builds with. Each part is a small bundle of
// particles and constraints in the engine, plus the facts the renderer needs
// (kind, material, size, whether it is a wheel or a cart).

import { MATERIALS } from './config.js';
import { addConstraint, addParticle, makeConstraint, makeParticle } from './physics.js';

let nextPartId = 1;

/** Hand out a fresh part id. Challenge structures use negative ids (unbreakable by eraser). */
export function newPartId() {
  const id = nextPartId;
  nextPartId += 1;
  return id;
}

export function resetPartIds() {
  nextPartId = 1;
}

function tag(engine, part, particles, constraints) {
  for (const p of particles) {
    p.partId = part.id;
    // A joint particle is shared by several parts: add it to the engine once,
    // or it would be integrated twice a substep and its velocity would double.
    if (!engine.particles.includes(p)) addParticle(engine, p);
  }
  for (const c of constraints) {
    c.partId = part.id;
    addConstraint(engine, c);
  }
  part.particles = particles;
  part.constraints = constraints;
  return part;
}

function particleAt(engine, x, y, invMass, radius, existing) {
  if (existing) return existing;
  return makeParticle(x, y, invMass, radius);
}

/**
 * A beam between two points. `snapA`/`snapB` are existing particles to join to
 * (an anchor pin, another beam's end) so structures connect instead of sliding.
 */
export function makeBeam(engine, x1, y1, x2, y2, materialName, snapA, snapB) {
  const material = MATERIALS[materialName];
  const invMass = 1 / material.density;
  const a = particleAt(engine, x1, y1, invMass, 5, snapA);
  const b = particleAt(engine, x2, y2, invMass, 5, snapB);
  const constraint = makeConstraint(a, b, 'beam', material, material.breakStrain, 3.5);
  const part = {
    id: newPartId(), kind: 'beam', material: materialName,
    x1, y1, x2, y2, width: 7,
  };
  return tag(engine, part, [a, b], [constraint]);
}

/** A plank: a wide beam, drawn thick, same physics as a beam. */
export function makePlank(engine, x1, y1, x2, y2, snapA, snapB) {
  const part = makeBeam(engine, x1, y1, x2, y2, 'wood', snapA, snapB);
  part.kind = 'plank';
  part.width = 16;
  part.constraints[0].kind = 'plank';
  part.constraints[0].radius = 8;
  return part;
}

/** A steel beam: heavier, much harder to snap. */
export function makeSteelBeam(engine, x1, y1, x2, y2, snapA, snapB) {
  const part = makeBeam(engine, x1, y1, x2, y2, 'steel', snapA, snapB);
  part.kind = 'steel';
  part.width = 6;
  return part;
}

/** A rope: a chain of small links, slack until pulled taut. */
export function makeRope(engine, x1, y1, x2, y2, snapA, snapB) {
  const material = MATERIALS.rope;
  const length = Math.hypot(x2 - x1, y2 - y1);
  const links = Math.max(3, Math.min(14, Math.round(length / 18)));
  const particles = [];
  const constraints = [];
  let prev = snapA || makeParticle(x1, y1, 1 / material.density, 3);
  particles.push(prev);
  for (let i = 1; i <= links; i += 1) {
    const t = i / links;
    const isLast = i === links;
    const p = isLast && snapB
      ? snapB
      : makeParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 1 / material.density, 3);
    particles.push(p);
    constraints.push(makeConstraint(prev, p, 'rope', material, material.breakStrain));
    prev = p;
  }
  const part = { id: newPartId(), kind: 'rope', material: 'rope', x1, y1, x2, y2, width: 3 };
  return tag(engine, part, particles, constraints);
}

/** A spring: two points joined by a soft, stretchy link. */
export function makeSpring(engine, x1, y1, x2, y2, snapA, snapB) {
  const material = MATERIALS.spring;
  const invMass = 1 / material.density;
  const a = particleAt(engine, x1, y1, invMass, 5, snapA);
  const b = particleAt(engine, x2, y2, invMass, 5, snapB);
  const constraint = makeConstraint(a, b, 'spring', material, material.breakStrain);
  const part = {
    id: newPartId(), kind: 'spring', material: 'spring',
    x1, y1, x2, y2, width: 5,
  };
  return tag(engine, part, [a, b], [constraint]);
}

/** A bouncy ball. */
export function makeBall(engine, x, y, radius = 16) {
  const material = MATERIALS.rubber;
  const p = makeParticle(x, y, 1 / material.density, radius);
  p.friction = material.friction;
  const part = {
    id: newPartId(), kind: 'ball', material: 'rubber',
    x, y, radius,
  };
  return tag(engine, part, [p], []);
}

/** A crate: four corner particles, edges plus diagonals so it holds its shape.
 * The corners are small (radius 3): a crate rests on the edge below it, not
 * on the corner below it, so stacks sit flat instead of balancing on points. */
export function makeCrate(engine, x, y, size = 44) {
  const material = MATERIALS.wood;
  const invMass = 1 / (material.density * 1.6);
  const half = size / 2;
  const corners = [
    makeParticle(x - half, y - half, invMass, 3),
    makeParticle(x + half, y - half, invMass, 3),
    makeParticle(x + half, y + half, invMass, 3),
    makeParticle(x - half, y + half, invMass, 3),
  ];
  const links = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  const constraints = links.map(([i, j]) => makeConstraint(corners[i], corners[j], 'beam', material, material.breakStrain, 3.5));
  const part = {
    id: newPartId(), kind: 'crate', material: 'wood',
    x, y, size,
  };
  return tag(engine, part, corners, constraints);
}

/**
 * A wheel: hub plus four rim particles, spokes and a rim ring. `motor` wheels
 * can be driven (driveWheel spins the rim) so carts roll on their own.
 */
export function makeWheel(engine, x, y, radius = 24, motor = false) {
  const material = MATERIALS.rubber;
  const hub = makeParticle(x, y, 1 / (material.density * 1.2), 6);
  const rim = [];
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2;
    rim.push(makeParticle(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 1 / material.density, 7));
  }
  const constraints = [];
  for (const r of rim) constraints.push(makeConstraint(hub, r, 'spoke', material, Infinity));
  for (let i = 0; i < 4; i += 1) {
    constraints.push(makeConstraint(rim[i], rim[(i + 1) % 4], 'beam', material, Infinity));
  }
  const part = {
    id: newPartId(), kind: 'wheel', material: 'rubber',
    x, y, radius, motor,
  };
  const tagged = tag(engine, part, [hub, ...rim], constraints);
  tagged.hub = hub;
  tagged.rim = rim;
  return tagged;
}

/** An anchor pin: a single fixed particle other parts snap onto. */
export function makeAnchor(engine, x, y) {
  const p = makeParticle(x, y, 0, 6);
  const part = {
    id: newPartId(), kind: 'anchor', material: 'steel',
    x, y,
  };
  return tag(engine, part, [p], []);
}

/**
 * The cart: a wooden chassis on two motor wheels. `drive` spins the wheels;
 * the bridge challenge is won when the cart reaches the flag.
 */
export function makeCart(engine, x, y) {
  const wood = MATERIALS.wood;
  // The cart is light (invMass 1.5): a bridge should carry it, not snap under it.
  const invMass = 1.5;
  const chassisA = makeParticle(x - 34, y - 26, invMass, 5);
  const chassisB = makeParticle(x + 34, y - 26, invMass, 5);
  const axleA = makeParticle(x - 24, y, invMass, 5);
  const axleB = makeParticle(x + 24, y, invMass, 5);
  const chassis = makeConstraint(chassisA, chassisB, 'beam', wood, Infinity);
  const left = makeConstraint(chassisA, axleA, 'beam', wood, Infinity);
  const right = makeConstraint(chassisB, axleB, 'beam', wood, Infinity);
  const cross = makeConstraint(chassisA, axleB, 'beam', wood, Infinity);
  const cross2 = makeConstraint(chassisB, axleA, 'beam', wood, Infinity);
  const wheelA = makeWheel(engine, x - 24, y + 8, 22, true);
  const wheelB = makeWheel(engine, x + 24, y + 8, 22, true);
  const mountA = makeConstraint(axleA, wheelA.hub, 'beam', wood, Infinity);
  const mountB = makeConstraint(axleB, wheelB.hub, 'beam', wood, Infinity);
  const particles = [chassisA, chassisB, axleA, axleB];
  const constraints = [chassis, left, right, cross, cross2, mountA, mountB];
  const part = {
    id: -100, kind: 'cart', material: 'wood',
    x, y, wheels: [wheelA, wheelB],
  };
  const tagged = tag(engine, part, particles, constraints);
  tagged.hub = chassisA;
  tagged.wheels = [wheelA, wheelB];
  return tagged;
}

/** A wrecking ball: a heavy steel sphere on a rope from a crane point. The
 * rope's first particle is pinned to the crane (invMass 0): without the
 * pin the whole rope falls off the crane and the ball never swings into
 * the castle — it just drops straight down beside it. */
export function makeWreckingBall(engine, craneX, craneY, dropX) {
  // A long rope: the ball must swing INTO the castle's midsection, not
  // just graze its top row. With the old 170px drop the ball's lowest
  // point sat above the castle top, so three balls barely dented it.
  // The crane hangs low (pivot y 200) so its bracket reads in the cover
  // shot's top edge: the rope is 220px, the ball rests at pivot + 240,
  // still mid-castle, and the shorter pendulum drops further from its
  // release point, so it hits at least as hard as the old 320px rope.
  const rope = makeRope(engine, craneX, craneY, dropX, craneY + 220);
  rope.particles[0].invMass = 0;
  const ball = makeBall(engine, dropX, craneY + 240, 26);
  // Much heavier than a whole crate (a crate's four corners mass ~6.4),
  // so the ball plows through instead of bouncing off the first crate
  // it meets. The long rope lets it swing deep into the castle's
  // midsection rather than grazing the top row.
  ball.particles[0].invMass = 1 / 16;
  ball.particles[0].restitution = 0.45;
  ball.kind = 'wreck';
  const link = makeConstraint(rope.particles[rope.particles.length - 1], ball.particles[0], 'rope', MATERIALS.rope, Infinity);
  link.partId = rope.id;
  addConstraint(engine, link);
  rope.constraints.push(link);
  return { rope, ball };
}
