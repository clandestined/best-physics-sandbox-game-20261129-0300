// Tumbleyard — the verlet physics engine. No library: points, constraints and
// collisions, written for this game. A body is a set of particles tied by
// constraints; a beam is two particles and one constraint, a crate is four
// particles and six, a wheel is a hub plus rim particles and spokes.

/** A point mass. `invMass` 0 pins it in place (anchors, ground joints). */
export function makeParticle(x, y, invMass, radius) {
  return {
    x, y, px: x, py: y,
    invMass, radius,
    friction: 0.5,
    id: 0,
    partId: -1,
  };
}

/**
 * A link between two particles. `kind` decides how it solves:
 * beam/plank/spoke pull both ways, rope only when stretched, spring softly.
 * `strength` is the strain at which it snaps; Infinity never snaps.
 * `radius` is the link's half-width, so round things can rest on it.
 */
export function makeConstraint(a, b, kind, material, strength, radius = 0) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a, b, kind, material,
    rest: Math.hypot(dx, dy),
    stiffness: material.stiffness,
    breakStrain: strength,
    radius,
    strain: 0,
    broken: false,
    id: 0,
    partId: -1,
  };
}

/** A static collider: an axis-aligned box (`kind: 'box'`) or a circle. */
export function makeStaticBox(x, y, w, h, friction = 0.7) {
  return { kind: 'box', x, y, w, h, friction };
}

export function makeStaticCircle(x, y, r, friction = 0.7) {
  return { kind: 'circle', x, y, r, friction };
}

/** The world the engine steps: particles, constraints, static colliders, dust. */
export function makeEngine() {
  return {
    particles: [],
    constraints: [],
    statics: [],
    dust: [],
    shake: 0,
    slowmo: 0,
    nextParticleId: 1,
    nextConstraintId: 1,
    wind: 0,
  };
}

export function addParticle(engine, particle) {
  particle.id = engine.nextParticleId;
  engine.nextParticleId += 1;
  engine.particles.push(particle);
  return particle;
}

export function addConstraint(engine, constraint) {
  constraint.id = engine.nextConstraintId;
  engine.nextConstraintId += 1;
  engine.constraints.push(constraint);
  return constraint;
}

/** Remove every particle and constraint belonging to part `partId`. A joint
 * particle shared with another part stays: it is still held by a constraint. */
export function removePart(engine, partId) {
  engine.constraints = engine.constraints.filter((c) => c.partId !== partId);
  const used = new Set();
  for (const c of engine.constraints) {
    used.add(c.a);
    used.add(c.b);
  }
  engine.particles = engine.particles.filter((p) => p.partId !== partId || used.has(p));
}

/** A puff of dust at (x, y): `count` motes drifting up and fading. */
export function spawnDust(engine, x, y, count, spread, color) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.5 + Math.random() * spread;
    engine.dust.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.6,
      life: 1,
      size: 2 + Math.random() * 4,
      color: color || '#cbb693',
    });
  }
  if (engine.dust.length > 400) engine.dust.splice(0, engine.dust.length - 400);
}

/** Move every particle one verlet step. `g` is gravity in px per substep squared
 * (already scaled for the substep length by stepEngine); `windAccel` likewise.
 * Velocity is capped: a particle that somehow gains an absurd speed (a
 * numerical blow-up) is reined in instead of exploding the world. */
export function integrateParticles(engine, g, windAccel) {
  const MAX_SPEED = 12;
  for (const p of engine.particles) {
    if (p.invMass === 0) continue;
    let vx = (p.x - p.px) * 0.999;
    let vy = (p.y - p.py) * 0.999;
    const speed = Math.hypot(vx, vy);
    if (speed > MAX_SPEED) {
      vx = (vx / speed) * MAX_SPEED;
      vy = (vy / speed) * MAX_SPEED;
    }
    p.px = p.x;
    p.py = p.y;
    p.x += vx + windAccel * p.invMass;
    p.y += vy + g;
  }
}

/** Pull each constraint toward its rest length; record strain for stress colour. */
export function solveConstraints(engine) {
  for (const c of engine.constraints) {
    if (c.broken) continue;
    const a = c.a;
    const b = c.b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    if (c.kind === 'rope' && dist <= c.rest) {
      c.strain = 0;
      continue;
    }
    const strain = (dist - c.rest) / c.rest;
    c.strain = strain;
    const diff = (dist - c.rest) / dist;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue;
    const k = c.stiffness * (c.kind === 'spring' ? 0.5 : 1);
    const ax = (dx * diff * k * a.invMass) / totalInv;
    const ay = (dy * diff * k * a.invMass) / totalInv;
    const bx = (dx * diff * k * b.invMass) / totalInv;
    const by = (dy * diff * k * b.invMass) / totalInv;
    a.x += ax;
    a.y += ay;
    b.x -= bx;
    b.y -= by;
  }
}

/** Snap constraints whose strain passed their breaking point. Returns breaks. */
export function breakStrainedConstraints(engine, onBreak) {
  let breaks = 0;
  for (const c of engine.constraints) {
    if (c.broken || c.breakStrain === Infinity) continue;
    if (Math.abs(c.strain) > c.breakStrain) {
      c.broken = true;
      breaks += 1;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      spawnDust(engine, mx, my, 10, 2.2, '#d8c49a');
      engine.shake = Math.min(14, engine.shake + 5);
      if (onBreak) onBreak(c, mx, my);
    }
  }
  return breaks;
}

/** Keep a particle out of every static box and circle. Pinned particles
 * (invMass 0, such as anchor pins) never move, so they are left alone — an
 * anchor can pin a bridge to a cliff face from inside the rock. */
export function collideWithStatics(engine, p) {
  if (p.invMass === 0) return;
  for (const s of engine.statics) {
    if (s.kind === 'box') {
      const nearestX = Math.max(s.x, Math.min(p.x, s.x + s.w));
      const nearestY = Math.max(s.y, Math.min(p.y, s.y + s.h));
      const dx = p.x - nearestX;
      const dy = p.y - nearestY;
      const distSq = dx * dx + dy * dy;
      if (distSq >= p.radius * p.radius) continue;
      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = (p.radius - dist) / dist;
        p.x += dx * push;
        p.y += dy * push;
      } else {
        // Centre inside the box: push out through the nearest face.
        const left = p.x - s.x;
        const right = s.x + s.w - p.x;
        const top = p.y - s.y;
        const bottom = s.y + s.h - p.y;
        const min = Math.min(left, right, top, bottom);
        if (min === top) p.y = s.y - p.radius;
        else if (min === bottom) p.y = s.y + s.h + p.radius;
        else if (min === left) p.x = s.x - p.radius;
        else p.x = s.x + s.w + p.radius;
      }
      // Ground friction: drag the previous position toward the contact.
      p.px += (p.x - p.px) * (1 - s.friction) * 0.35;
    } else {
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const minDist = p.radius + s.r;
      if (dist >= minDist) continue;
      const push = (minDist - dist) / dist;
      p.x += dx * push;
      p.y += dy * push;
    }
  }
}

/** Push overlapping particles apart, heavier one moving less. */
export function collideParticles(engine) {
  const list = engine.particles;
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      const totalInv = a.invMass + b.invMass;
      if (totalInv === 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const push = (minDist - dist) / dist;
      const wa = a.invMass / totalInv;
      const wb = b.invMass / totalInv;
      a.x -= dx * push * wa;
      a.y -= dy * push * wa;
      b.x += dx * push * wb;
      b.y += dy * push * wb;
    }
  }
}

/** Keep round things from falling through beams: collide particles with beam segments. */
export function collideWithSegments(engine) {
  for (const p of engine.particles) {
    if (p.invMass === 0) continue;
    for (const c of engine.constraints) {
      if (c.broken || c.radius === 0) continue;
      if (p === c.a || p === c.b) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const lenSq = dx * dx + dy * dy || 1;
      let t = ((p.x - c.a.x) * dx + (p.y - c.a.y) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const closestX = c.a.x + t * dx;
      const closestY = c.a.y + t * dy;
      const ox = p.x - closestX;
      const oy = p.y - closestY;
      const dist = Math.hypot(ox, oy);
      const minDist = p.radius + c.radius;
      // A particle sitting on the segment's centreline is a joint of a
      // structure (two beams sharing a node), not something resting on it.
      if (dist >= minDist || dist < 1.5) continue;
      const push = (minDist - dist) / dist;
      p.x += ox * push;
      p.y += oy * push;
      // Rolling friction on the beam: drag the previous position a little.
      p.px += (p.x - p.px) * 0.12;
    }
  }
}

/** One fixed step of the whole simulation. Returns how many beams snapped. */
export function stepEngine(engine, dt, gravity, onBreak) {
  const steps = 2;
  // A substep lasts dt/steps seconds; in 60fps ticks that is h, and verlet
  // adds acceleration * h^2 per substep, so gravity stays true at any dt.
  const h = (dt * 60) / steps;
  const g = gravity * h * h;
  const windAccel = engine.wind * h * h;
  let breaks = 0;
  for (let s = 0; s < steps; s += 1) {
    integrateParticles(engine, g, windAccel);
    for (let i = 0; i < 20; i += 1) solveConstraints(engine);
    for (const p of engine.particles) collideWithStatics(engine, p);
    collideWithSegments(engine);
    collideParticles(engine);
  }
  breaks = breakStrainedConstraints(engine, onBreak);
  // Dust drifts up and fades.
  for (const d of engine.dust) {
    d.x += d.vx;
    d.y += d.vy;
    d.vy -= 0.01;
    d.life -= 0.02;
  }
  engine.dust = engine.dust.filter((d) => d.life > 0);
  engine.shake *= 0.88;
  if (engine.shake < 0.2) engine.shake = 0;
  return breaks;
}
