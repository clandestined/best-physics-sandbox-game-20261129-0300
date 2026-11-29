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
    // Bounce on impact, 0 by default (crates settle dead). A wrecking
    // ball needs some, or it wedges into the castle's stepped face and
    // stops instead of rebounding for another swing.
    restitution: 0,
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
    rings: [],
    shake: 0,
    slowmo: 0,
    nextParticleId: 1,
    nextConstraintId: 1,
    wind: 0,
    impactCooldown: 0,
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

/** A few spinning wood chips at (x, y): thin rectangles that tumble as
 * they fly, for when a beam snaps or a crate smashes. */
export function spawnChips(engine, x, y, count, color) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 3;
    engine.dust.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1,
      life: 1,
      size: 3 + Math.random() * 3,
      color: color || '#a4713a',
      chip: true,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
    });
  }
  if (engine.dust.length > 400) engine.dust.splice(0, engine.dust.length - 400);
}

/** A shockwave ring at (x, y): a thin circle that expands and fades,
 * for the moment of a hard impact. */
export function spawnRing(engine, x, y) {
  engine.rings.push({ x, y, r: 6, life: 1 });
  if (engine.rings.length > 12) engine.rings.shift();
}

/** The full impact burst for a high-speed collision: dust, wood chips,
 * a shockwave ring on hard hits, and a micro-shake. One named call, so
 * the feel code reads as one job in the source outline. The solver
 * itself is untouched: this only spawns particles and shake on top of it. */
export function spawnImpactBurst(engine, x, y, hard) {
  spawnDust(engine, x, y, hard ? 10 : 6, 2.5, '#d8c49a');
  spawnChips(engine, x, y, hard ? 4 : 2, '#a4713a');
  if (hard) spawnRing(engine, x, y);
  engine.shake = Math.min(10, engine.shake + (hard ? 4 : 2));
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
      spawnChips(engine, mx, my, 4, '#a4713a');
      engine.shake = Math.min(14, engine.shake + 5);
      if (onBreak) onBreak(c, mx, my);
    }
  }
  return breaks;
}

/** Keep a particle out of every static box and circle. Pinned particles
 * (invMass 0, such as anchor pins) never move, so they are left alone — an
 * anchor can pin a bridge to a cliff face from inside the rock.
 * `friction` applies the ground-friction drag on the velocity: it must run
 * once per substep, not once per interleaved collision pass, or the drag
 * multiplies and brakes anything rolling on the ground. */
export function collideWithStatics(engine, p, friction = true) {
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
      if (friction) p.px += (p.x - p.px) * (1 - s.friction) * 0.35;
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
export function collideParticles(engine, friction = true) {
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
      if (friction) {
        // Kill the relative normal velocity, but only while the pair is
        // approaching: a separating pair must be free to part, or a ball
        // wedged against a wall freezes instead of swinging back.
        const nx = dx / dist;
        const ny = dy / dist;
        const vnRel = ((b.x - b.px) - (a.x - a.px)) * nx + ((b.y - b.py) - (a.y - a.py)) * ny;
        if (vnRel < 0) {
          // Restitution: the pair rebounds with e times the approach
          // speed instead of stopping dead (e = 0 for crates, so they
          // still settle; the wrecking ball bounces).
          const e = Math.max(a.restitution || 0, b.restitution || 0);
          const k = 1 + e;
          a.px -= nx * vnRel * k * wa;
          a.py -= ny * vnRel * k * wa;
          b.px += nx * vnRel * k * wb;
          b.py += ny * vnRel * k * wb;
        }
        // Hard-impact feedback: a fast approach throws up dust and chips
        // plus a micro-shake, so a smash reads as a smash in real play,
        // not only in the staged shots. Gated by a short cooldown (10
        // frames) so a resting stack does not flood the scene, and only
        // in this full-friction pass (once per substep), never in the
        // position-only interleave passes.
        if (vnRel < -3 && engine.impactCooldown <= 0) {
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          spawnImpactBurst(engine, mx, my, vnRel < -5);
          engine.impactCooldown = 10;
        }
        // Contact friction: a touch of the sliding velocity dies on contact,
        // so stacked crates settle instead of skidding apart sideways.
        a.px += (a.x - a.px) * 0.12;
        a.py += (a.y - a.py) * 0.12;
        b.px += (b.x - b.px) * 0.12;
        b.py += (b.y - b.py) * 0.12;
      }
    }
  }
}

/** Keep round things from falling through beams: collide particles with beam segments.
 * Two-sided: the particle and the segment's endpoints share the push by
 * inverse mass (the closest point on the segment counts as a virtual
 * particle), so a crate resting on another crate pushes both apart instead
 * of ramming the lower crate's corners down into itself. The normal
 * velocity dies on contact (both sides): a resting crate must rest, not
 * keep accelerating down through the crate below it while the solver turns
 * the compression into a sideways shear that walks the whole stack apart.
 * A particle is pushed out along the side it came from (its previous
 * position): once a crate corner crosses a beam's centreline, pushing along
 * the current offset would drag it THROUGH the beam instead of out of it.
 * A particle sitting on the centreline in both steps is a joint of a
 * structure (two beams sharing a node), not something resting on it — that
 * one is left alone. */
export function collideWithSegments(engine, friction = true, drag = true) {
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
      let ox = p.x - closestX;
      let oy = p.y - closestY;
      const dist = Math.hypot(ox, oy);
      const minDist = p.radius + c.radius;
      if (dist >= minDist) continue;
      // Side the particle was on last step, relative to the same point.
      const pox = p.px - closestX;
      const poy = p.py - closestY;
      const prevDist = Math.hypot(pox, poy);
      if (dist < 1.5 && prevDist < 1.5) continue;
      let nx;
      let ny;
      if (dist < 1.5 || ox * pox + oy * poy < 0) {
        // Crossed (or sitting on) the centreline: push back to the side
        // it came from, so a corner resting on a crate edge stays above
        // the edge instead of tunnelling under it.
        if (prevDist > 0.5) {
          nx = pox / prevDist;
          ny = poy / prevDist;
        } else {
          nx = 0;
          ny = -1;
        }
      } else {
        nx = ox / dist;
        ny = oy / dist;
      }
      const push = minDist - dist;
      // Split the push by inverse mass: the closest point on the segment
      // is a virtual particle with the endpoints' interpolated invMass.
      const segInv = (1 - t) * c.a.invMass + t * c.b.invMass;
      const totalInv = p.invMass + segInv;
      if (totalInv === 0) continue;
      const pMove = push * (segInv / totalInv);
      const sMove = push * (p.invMass / totalInv);
      p.x += nx * pMove;
      p.y += ny * pMove;
      c.a.x -= nx * sMove * (1 - t);
      c.a.y -= ny * sMove * (1 - t);
      c.b.x -= nx * sMove * t;
      c.b.y -= ny * sMove * t;
      if (friction) {
        // Kill the relative normal velocity, shared by inverse mass (an
        // inelastic hit): the heavy wrecking ball keeps most of its speed
        // through a light beam, while a resting crate corner still loses
        // its fall speed. Zeroing the particle outright would stop the
        // ball dead on the first beam it touches.
        const vnP = (p.x - p.px) * nx + (p.y - p.py) * ny;
        const vnA = (c.a.x - c.a.px) * nx + (c.a.y - c.a.py) * ny;
        const vnB = (c.b.x - c.b.px) * nx + (c.b.y - c.b.py) * ny;
        const vnSeg = vnA * (1 - t) + vnB * t;
        const vnRel = vnP - vnSeg;
        // Only while approaching: a separating contact must be free to
        // part, or a ball wedged against a wall freezes instead of
        // swinging back on its rope.
        if (vnRel < 0) {
          const wP = p.invMass / totalInv;
          const wS = segInv / totalInv;
          const k = 1 + (p.restitution || 0);
          p.px += nx * vnRel * k * wP;
          p.py += ny * vnRel * k * wP;
          c.a.px -= nx * vnRel * k * wS * (1 - t);
          c.a.py -= ny * vnRel * k * wS * (1 - t);
          c.b.px -= nx * vnRel * k * wS * t;
          c.b.py -= ny * vnRel * k * wS * t;
        }
        // Rolling friction on the beam. A bouncing particle (the wrecking
        // ball) is exempt: the drag would damp its rebound to zero within
        // a frame and wedge it into the castle. Crates get it on every
        // pass, which is what keeps a stack from skidding apart.
        if (drag && !(p.restitution > 0)) p.px += (p.x - p.px) * 0.06;
      }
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
    // Collisions run inside the constraint loop, not only after it: 20
    // solver iterations can drag a resting corner back through the edge
    // it sits on before any collision sees it, so contacts are re-enforced
    // every few iterations and once more at the end of the substep.
    for (let i = 0; i < 20; i += 1) {
      solveConstraints(engine);
      if (i % 5 === 4) {
        // Position-only passes for particles (their friction and velocity
        // kill run once per substep, in the final pass below, or they
        // multiply and brake anything rolling). Segments run fully: their
        // velocity kill is what keeps a crate stack from gaining fall
        // speed. Statics stay out of the loop entirely — the ground is
        // immovable, and pushing a particle out of it five times a substep
        // adds upward velocity that makes wheels chatter and lose grip.
        collideWithSegments(engine, true, true);
        collideParticles(engine, false);
      }
    }
    for (const p of engine.particles) collideWithStatics(engine, p);
    collideWithSegments(engine);
    collideParticles(engine);
  }
  breaks = breakStrainedConstraints(engine, onBreak);
  // Dust drifts up and fades; chips tumble as they fly.
  for (const d of engine.dust) {
    d.x += d.vx;
    d.y += d.vy;
    d.vy -= 0.01;
    d.life -= 0.02;
    if (d.chip) d.angle = (d.angle || 0) + (d.spin || 0);
  }
  engine.dust = engine.dust.filter((d) => d.life > 0);
  // Shockwave rings expand and fade.
  for (const r of engine.rings) {
    r.r += 2.2;
    r.life -= 0.04;
  }
  engine.rings = engine.rings.filter((r) => r.life > 0);
  if (engine.impactCooldown > 0) engine.impactCooldown -= 1;
  engine.shake *= 0.88;
  if (engine.shake < 0.2) engine.shake = 0;
  return breaks;
}
