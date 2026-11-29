// Tumbleyard — the renderer. One job: draw the world on canvas so it reads as
// a place, not a diagram: dusk sky, hills, textured materials, stress colour
// that shows force, dust and shake when things break.

import { MATERIALS, WORLD } from './config.js';

const trails = new Map();

/** Stress colour: calm green through amber to breaking red. Strain shows
 * early (amber from 25% of breaking strain, fully amber by 45%) so load
 * reads before failure: the wrecking-ball rope runs at 26-32% under a
 * 16-mass ball, and at the old 35% onset that genuinely strained part
 * read as calm. Beams in this engine almost never stretch (pin joints
 * rotate instead), so the rope is the part that proves the stress system. */
export function stressColor(strain, breakStrain, base) {
  const ratio = Math.min(1, Math.abs(strain) / Math.max(0.01, breakStrain));
  if (ratio < 0.25) return base;
  if (ratio < 0.65) return mixColor(base, '#f5a623', Math.min(1, (ratio - 0.25) / 0.2));
  return mixColor('#f5a623', '#d63c2a', (ratio - 0.65) / 0.35);
}

function mixColor(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** The whole frame: sky, hills, terrain, parts, dust, ghost preview.
 * `view.zoom` is a world rect the screenshot shots use to crop to the
 * action (flight, build, cover): the camera scales it to fill the canvas,
 * so the subject is large instead of lost in empty sky. Normal play never
 * sets it, so input mapping is untouched. */
export function drawScene(ctx, world, view) {
  const { width, height } = WORLD;
  ctx.save();
  // Screen shake first (screen pixels), then the camera: shaking after
  // the zoom would multiply the shake by the zoom factor.
  if (world.engine.shake > 0.3) {
    ctx.translate((Math.random() - 0.5) * world.engine.shake, (Math.random() - 0.5) * world.engine.shake);
  }
  if (view.zoom) {
    const z = view.zoom;
    const scale = Math.min(width / z.w, height / z.h);
    ctx.translate((width - z.w * scale) / 2 - z.x * scale, (height - z.h * scale) / 2 - z.y * scale);
    ctx.scale(scale, scale);
  }
  drawSky(ctx, world, width, height);
  drawHills(ctx, world, width, height);
  drawTerrain(ctx, world);
  drawChallengeMarks(ctx, world);
  drawContactShadows(ctx, world);
  drawParts(ctx, world);
  drawDust(ctx, world);
  if (view.showGrid) drawGrid(ctx, world);
  if (view.ghost) drawGhost(ctx, view.ghost);
  ctx.restore();
}

/** One dusk sky per challenge, so the four screenshots do not share an
 * identical backdrop: same dusk family, different sun and tint. */
const SKIES = {
  // hillFar/hillNear: [amplitude, frequency] of each hill silhouette, so
  // every challenge has its own horizon. clouds: how many drift across.
  yard: { top: '#2c2a55', mid: '#6b4a7a', low: '#c96f4a', bot: '#e8a35c', sunX: 1020, sunY: 150, stars: 24, far: '#4a3a63', near: '#3a2f4e', hillFar: [46, 0.006], hillNear: [26, 0.009], clouds: 5 },
  bridge: { top: '#1f2a52', mid: '#4a6a8a', low: '#d98a4a', bot: '#f2b25c', sunX: 240, sunY: 130, stars: 12, far: '#3a4a63', near: '#2f3a4e', hillFar: [60, 0.004], hillNear: [18, 0.012], clouds: 3 },
  tower: { top: '#3a1f4d', mid: '#7a3a6e', low: '#c94a6e', bot: '#e86a5c', sunX: 1080, sunY: 110, stars: 30, far: '#4a2f52', near: '#3a2340', hillFar: [30, 0.010], hillNear: [34, 0.007], clouds: 7 },
  demo: { top: '#14122a', mid: '#3a2a55', low: '#8a4a5a', bot: '#c97a4a', sunX: 180, sunY: 180, stars: 40, far: '#2f2440', near: '#241c33', hillFar: [50, 0.008], hillNear: [22, 0.011], clouds: 4 },
};

function skyFor(world) {
  return SKIES[world.challengeId] || SKIES.yard;
}

function drawSky(ctx, world, width, height) {
  const palette = skyFor(world);
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, palette.top);
  sky.addColorStop(0.45, palette.mid);
  sky.addColorStop(0.75, palette.low);
  sky.addColorStop(1, palette.bot);
  ctx.fillStyle = sky;
  ctx.fillRect(-60, -60, width + 120, height + 120);
  // Low sun.
  const sun = ctx.createRadialGradient(palette.sunX, palette.sunY, 10, palette.sunX, palette.sunY, 120);
  sun.addColorStop(0, 'rgba(255, 226, 160, 0.95)');
  sun.addColorStop(0.4, 'rgba(255, 190, 110, 0.55)');
  sun.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(palette.sunX - 140, palette.sunY - 140, 280, 280);
  ctx.fillStyle = '#ffe2a0';
  ctx.beginPath();
  ctx.arc(palette.sunX, palette.sunY, 34, 0, Math.PI * 2);
  ctx.fill();
  // Drifting clouds (count differs per challenge).
  ctx.fillStyle = 'rgba(255, 220, 200, 0.20)';
  for (let i = 0; i < palette.clouds; i += 1) {
    const cx = ((i * 290 + world.time * 6) % 1500) - 120;
    const cy = 70 + i * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 40, cy + 6, 50, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Early stars up high.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  for (let i = 0; i < palette.stars; i += 1) {
    const sx = (i * 173 + 41) % width;
    const sy = (i * 97 + 13) % 130;
    ctx.fillRect(sx, sy, 2, 2);
  }
}

function drawHills(ctx, world, width, height) {
  const palette = skyFor(world);
  // Far hills (silhouette differs per challenge).
  ctx.fillStyle = palette.far;
  ctx.beginPath();
  ctx.moveTo(0, 560);
  for (let x = 0; x <= width; x += 80) {
    ctx.lineTo(x, 520 + Math.sin(x * palette.hillFar[1] + 1.2) * palette.hillFar[0]);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.fill();
  // Distant Tumbleyard silhouettes on the far horizon: a thin crane and a
  // spindly tree, in the far-hill colour so they read as far away, not as
  // foreground props. Their bases sit on the far hill line.
  // The crane stands at x=420: fully inside every shot zoom (build starts
  // 230, collapse 150, flight 280), clear of the cart (x 254-360 in
  // build), the tower (x ~600) and the FINISH flag (x 1080). The old
  // x=240 put the jib past the build zoom's left edge and the mast right
  // behind the cart's wheels. The second tree (x=1030) read as a lollipop
  // next to the falling crates / FINISH flag, so it is gone; the x=180
  // tree stays.
  const hillTopAt = (x) => 520 + Math.sin(x * palette.hillFar[1] + 1.2) * palette.hillFar[0];
  ctx.strokeStyle = palette.far;
  ctx.fillStyle = palette.far;
  const craneY = hillTopAt(420);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(420, craneY);
  ctx.lineTo(420, craneY - 64);
  ctx.moveTo(420, craneY - 64);
  ctx.lineTo(488, craneY - 58);
  ctx.moveTo(420, craneY - 64);
  ctx.lineTo(388, craneY - 60);
  ctx.stroke();
  for (const tx of [180]) {
    const ty = hillTopAt(tx);
    // A round canopy on a trunk: the old triangle read as an arrowhead
    // pointing up, not as a tree.
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx, ty - 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tx, ty - 40, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  // Near hills.
  ctx.fillStyle = palette.near;
  ctx.beginPath();
  ctx.moveTo(0, 600);
  for (let x = 0; x <= width; x += 64) {
    ctx.lineTo(x, 585 + Math.sin(x * palette.hillNear[1] + 4.0) * palette.hillNear[0]);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.fill();
}

function drawTerrain(ctx, world) {
  const id = world.challengeId;
  // Flat ground, darker toward the bottom: the ground reads as deep soil
  // instead of a flat brown strip.
  const groundGrad = ctx.createLinearGradient(0, WORLD.groundY, 0, WORLD.groundY + 100);
  groundGrad.addColorStop(0, '#5d4630');
  groundGrad.addColorStop(1, '#453220');
  if (id === 'bridge') {
    // Left cliff and right cliff, chasm between.
    drawCliff(ctx, -40, 470, WORLD.groundY);
    drawCliff(ctx, 720, 600, WORLD.groundY);
    // Chasm floor far below. Cliffs and floor run to y=820, not 720: a
    // zoom rect that reaches past the world's bottom edge would otherwise
    // show sky colour under the terrain.
    ctx.fillStyle = '#241a12';
    ctx.fillRect(430, 700, 290, 120);
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(430, 700, 290, 4);
  } else if (id === 'demo') {
    ctx.fillStyle = groundGrad;
    ctx.fillRect(-40, WORLD.groundY, 1360, 100);
    drawGrass(ctx, -40, WORLD.groundY, 1360);
    // The castle hill: a flat-topped mound whose top matches the physics
    // box (flat at y=572, x 775-985), sloping down to the ground.
    // A vertical gradient (pale top, deep base) + two rock strata, clipped
    // to the mound, so the hill reads as built earth instead of a flat
    // brown block. Same strata style as the cliffs in drawCliff.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(745, WORLD.groundY);
    ctx.lineTo(775, 572);
    ctx.lineTo(985, 572);
    ctx.lineTo(1015, WORLD.groundY);
    ctx.closePath();
    ctx.clip();
    const moundGrad = ctx.createLinearGradient(0, 572, 0, WORLD.groundY);
    moundGrad.addColorStop(0, '#7d6244');
    moundGrad.addColorStop(1, '#453220');
    ctx.fillStyle = moundGrad;
    ctx.fillRect(745, 572, 270, WORLD.groundY - 572);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(745, 590);
    ctx.lineTo(1015, 586);
    ctx.moveTo(745, 606);
    ctx.lineTo(1015, 602);
    ctx.stroke();
    ctx.restore();
    drawGrass(ctx, 775, 572, 210);
  } else {
    ctx.fillStyle = groundGrad;
    ctx.fillRect(-40, WORLD.groundY, 1360, 100);
    drawGrass(ctx, -40, WORLD.groundY, 1360);
  }
}

/** Contact shadows: a thin dark ellipse on the ground directly under a
 * wheel, ball or crate close to the ground, so the part reads as resting
 * ON the ground instead of floating over it. The shadow plane is the
 * flat ground — except in demo, where the castle sits on a flat-topped
 * mound (top y=572, x 775-985): a crate on the mound is shadowed on the
 * mound top, not on the flat ground 48px below it (that would read as
 * floating). The shadow fades as the part leaves its plane. */
function drawContactShadows(ctx, world) {
  const groundY = WORLD.groundY;
  const shadow = (x, yBottom, rx) => {
    const planeY = world.challengeId === 'demo' && x >= 775 && x <= 985 ? 572 : groundY;
    const gap = planeY - yBottom;
    if (gap < -6 || gap > 40) return;
    if (world.challengeId === 'bridge' && x > 430 && x < 720) return;
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.24 * Math.max(0, 1 - gap / 40)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, planeY + 4, rx, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const part of world.parts) {
    if (part.kind === 'wheel') {
      const hub = part.hub || part.particles[0];
      if (hub) shadow(hub.x, hub.y + (part.radius || 14), (part.radius || 14) * 0.9);
    } else if (part.kind === 'ball' || part.kind === 'wreck') {
      const p = part.particles[0];
      if (p) shadow(p.x, p.y + (part.radius || 12), (part.radius || 12) * 0.9);
    } else if (part.kind === 'crate') {
      let cx = 0;
      let bottom = -Infinity;
      for (const p of part.particles) {
        cx += p.x;
        bottom = Math.max(bottom, p.y);
      }
      shadow(cx / part.particles.length, bottom, 26);
    }
  }
  if (world.cart) {
    for (const wheel of world.cart.wheels) {
      const hub = wheel.hub || wheel.particles[0];
      if (hub) shadow(hub.x, hub.y + (wheel.radius || 14), (wheel.radius || 14) * 0.9);
    }
  }
}

function drawCliff(ctx, x, w, top) {
  // Vertical gradient, darker toward the bottom: the cliff reads as deep
  // rock instead of a flat brown block.
  const grad = ctx.createLinearGradient(0, top, 0, 820);
  grad.addColorStop(0, '#6b5138');
  grad.addColorStop(1, '#453220');
  ctx.fillStyle = grad;
  ctx.fillRect(x, top, w, 820 - top);
  ctx.fillStyle = '#7d6244';
  ctx.fillRect(x, top, w, 10);
  // Rock strata.
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    const y = top + 26 + i * 22;
    ctx.beginPath();
    ctx.moveTo(x + 6, y);
    ctx.lineTo(x + w - 6, y + (i % 2 === 0 ? 4 : -4));
    ctx.stroke();
  }
  // Small stones embedded in the strata, at deterministic spots.
  ctx.fillStyle = '#5d4630';
  for (let i = 0; i < 4; i += 1) {
    const sx = x + 14 + ((i * 53 + 11) % Math.max(20, w - 28));
    const sy = top + 34 + i * 24;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  drawGrass(ctx, x, top, w);
}

function drawGrass(ctx, x, top, w) {
  ctx.fillStyle = '#5e8a4a';
  ctx.fillRect(x, top - 4, w, 10);
  ctx.fillStyle = '#6fa055';
  // Blades vary in height and width by a deterministic hash of their x, so
  // the grass reads as grown, not stamped: no two neighbouring blades match.
  for (let gx = x + 8; gx < x + w - 8; gx += 18) {
    const bh = 6 + ((gx * 37) % 10);
    const bw = 6 + ((gx * 13) % 5);
    ctx.beginPath();
    ctx.moveTo(gx, top - 4);
    ctx.lineTo(gx + bw / 2, top - 4 - bh);
    ctx.lineTo(gx + bw, top - 4);
    ctx.fill();
  }
  // Dirt speckles.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 40; i += 1) {
    const sx = (i * 137) % 1280;
    const sy = WORLD.groundY + 18 + ((i * 61) % 60);
    ctx.fillRect(sx, sy, 3, 2);
  }
}

function drawChallengeMarks(ctx, world) {
  const id = world.challengeId;
  if (id === 'tower') {
    // The star line the tower must reach.
    const y = world.challenge.starLineY;
    ctx.save();
    // A soft gold halo behind the star line: a faint vertical wash so
    // the line reads as luminous, not a flat dash. Warm only, 0.22 alpha.
    const halo = ctx.createLinearGradient(0, y - 22, 0, y + 22);
    halo.addColorStop(0, 'rgba(255, 224, 102, 0)');
    halo.addColorStop(0.5, 'rgba(255, 224, 102, 0.22)');
    halo.addColorStop(1, 'rgba(255, 224, 102, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(60, y - 22, 1160, 44);
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.globalAlpha = 0.85 + Math.sin(world.time * 3) * 0.15;
    ctx.beginPath();
    ctx.moveTo(60, y);
    ctx.lineTo(1220, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('★ STAR LINE — build above here ★', 480, y - 12);
    ctx.restore();
  }
  if (id === 'bridge' && world.flag) {
    // The finish flag on the far cliff.
    const { x, y } = world.flag;
    ctx.strokeStyle = '#e8e4d8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 64);
    ctx.stroke();
    const wave = Math.sin(world.time * 4) * 4;
    ctx.fillStyle = world.won ? '#58c96b' : '#ff5d47';
    ctx.beginPath();
    ctx.moveTo(x, y - 64);
    ctx.lineTo(x + 44, y - 52 + wave);
    ctx.lineTo(x, y - 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8e4d8';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('FINISH', x - 8, y + 22);
  }
  if (id === 'demo') {
    // The crane the wrecking balls hang from, over the castle. The pivot
    // sits high (y 90): in the cover shot's zoom the cable enters from
    // the top edge, and the bracket stays out of frame.
    ctx.strokeStyle = '#3a3f46';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(880, 90);
    ctx.lineTo(880, 40);
    ctx.lineTo(940, 40);
    ctx.stroke();
    ctx.fillStyle = '#3a3f46';
    ctx.fillRect(868, 84, 24, 12);
    ctx.fillStyle = '#e8e4d8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`WRECKING BALLS: ${'●'.repeat(world.ballsLeft)}${'○'.repeat(Math.max(0, 3 - world.ballsLeft))}`, 905, 120);
  }
}

function drawParts(ctx, world) {
  for (const part of world.parts) {
    if (part.kind === 'cart') continue;
    drawPart(ctx, world, part);
  }
  if (world.cart) drawCart(ctx, world, world.cart);
}

function drawPart(ctx, world, part) {
  switch (part.kind) {
    case 'beam':
    case 'steel':
    case 'plank':
      drawBeam(ctx, part);
      break;
    case 'rope':
      drawRope(ctx, part);
      break;
    case 'spring':
      drawSpring(ctx, part);
      break;
    case 'ball':
    case 'wreck':
      drawBall(ctx, world, part);
      break;
    case 'crate':
      drawCrate(ctx, part);
      break;
    case 'wheel':
      drawWheel(ctx, part);
      break;
    case 'anchor':
      drawAnchor(ctx, part);
      break;
    default:
      break;
  }
}

function drawBeam(ctx, part) {
  const c = part.constraints[0];
  if (!c || c.broken) return;
  const material = MATERIALS[part.material];
  const color = stressColor(c.strain, c.breakStrain, material.color);
  const w = part.width || 7;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.save();
  // A thin dark outline behind the beam: the beam gets a sharp edge and
  // reads as a solid object with dimension instead of a flat colour bar.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = w + 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  // Wood grain / steel edge: a lighter line along the beam.
  ctx.strokeStyle = material.light;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(1.5, w * 0.28);
  ctx.beginPath();
  ctx.moveTo(c.a.x + nx * w * 0.18, c.a.y + ny * w * 0.18);
  ctx.lineTo(c.b.x + nx * w * 0.18, c.b.y + ny * w * 0.18);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Rivets at both ends, on every beam: joints read as bolted, built work.
  ctx.fillStyle = material.dark;
  ctx.beginPath();
  ctx.arc(c.a.x, c.a.y, 2.5, 0, Math.PI * 2);
  ctx.arc(c.b.x, c.b.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Near breaking: a hot glow.
  const ratio = Math.abs(c.strain) / Math.max(0.01, c.breakStrain);
  if (ratio > 0.6) {
    ctx.strokeStyle = `rgba(214, 60, 42, ${0.25 + ratio * 0.4})`;
    ctx.lineWidth = w + 6;
    ctx.beginPath();
    ctx.moveTo(c.a.x, c.a.y);
    ctx.lineTo(c.b.x, c.b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRope(ctx, part) {
  const material = MATERIALS.rope;
  // The rope is coloured by its worst link, like a beam: it is a
  // load-bearing part (it holds a 16-mass ball at 26-32% of breaking
  // strain), so its load reads instead of hiding behind a flat colour.
  // The calm colour is a neutral cream-grey, so the stressed colour stands
  // out against it. A loaded link gets a wide amber halo plus a bright
  // core (yellow to red by strain): the 3px rope is too thin for a subtle
  // tint to read (at the cover capture the rope runs at 26% of breaking
  // strain, a 2% colour blend), so the load needs width + glow, and the
  // dark centre line is skipped while loaded so it cannot dim the core.
  let maxRatio = 0;
  for (const c of part.constraints) {
    if (c.broken) continue;
    maxRatio = Math.max(maxRatio, Math.abs(c.strain) / Math.max(0.01, c.breakStrain));
  }
  const loaded = maxRatio >= 0.25;
  ctx.save();
  ctx.lineCap = 'round';
  if (loaded) {
    ctx.strokeStyle = maxRatio >= 0.65 ? 'rgba(255, 59, 47, 0.45)' : 'rgba(255, 165, 30, 0.45)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    let started = false;
    for (const c of part.constraints) {
      if (c.broken) continue;
      if (!started) {
        ctx.moveTo(c.a.x, c.a.y);
        started = true;
      }
      ctx.lineTo(c.b.x, c.b.y);
    }
    ctx.stroke();
  }
  // One continuous stroke in the worst-link colour: per-link colours
  // made the rope read as stripes (adjacent links at different strains),
  // and the stress signal is the worst link, not each link. A broken
  // link still breaks the path, so a snapped rope shows its gap.
  const coreColor = maxRatio < 0.25 ? material.color : mixColor('#ffb703', '#ff3b2f', Math.min(1, (maxRatio - 0.25) / 0.4));
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = loaded ? 4 : 3;
  ctx.beginPath();
  let coreStarted = false;
  for (const c of part.constraints) {
    if (c.broken) { coreStarted = false; continue; }
    if (!coreStarted) {
      ctx.moveTo(c.a.x, c.a.y);
      coreStarted = true;
    }
    ctx.lineTo(c.b.x, c.b.y);
  }
  ctx.stroke();
  // A hot cream filament down the centre of a loaded rope: the warm
  // ember accent, #fff3c4 only — never cold neon. It sits inside the
  // amber core so the load reads as heat, not as a flat colour bar.
  if (loaded) {
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    let filStarted = false;
    for (const c of part.constraints) {
      if (c.broken) { filStarted = false; continue; }
      if (!filStarted) {
        ctx.moveTo(c.a.x, c.a.y);
        filStarted = true;
      }
      ctx.lineTo(c.b.x, c.b.y);
    }
    ctx.stroke();
  }
  if (!loaded) {
    ctx.strokeStyle = material.dark;
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    for (const c of part.constraints) {
      if (c.broken) continue;
      if (!started) {
        ctx.moveTo(c.a.x, c.a.y);
        started = true;
      }
      ctx.lineTo(c.b.x, c.b.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpring(ctx, part) {
  const c = part.constraints[0];
  if (!c || c.broken) return;
  const coils = 7;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.save();
  ctx.strokeStyle = MATERIALS.spring.color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(c.a.x, c.a.y);
  for (let i = 1; i < coils; i += 1) {
    const t = i / coils;
    const side = i % 2 === 0 ? 1 : -1;
    ctx.lineTo(c.a.x + dx * t + nx * 7 * side, c.a.y + dy * t + ny * 7 * side);
  }
  ctx.lineTo(c.b.x, c.b.y);
  ctx.stroke();
  ctx.restore();
}

function drawBall(ctx, world, part) {
  const p = part.particles[0];
  if (!p) return;
  recordTrail(part.id, p.x, p.y);
  drawTrail(ctx, part.id, part.kind === 'wreck' ? '#9aa4b2' : '#ff8a5c');
  const r = part.radius;
  const grad = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  if (part.kind === 'wreck') {
    grad.addColorStop(0, '#8b98a8');
    grad.addColorStop(0.6, '#5a6675');
    grad.addColorStop(1, '#333b46');
  } else {
    grad.addColorStop(0, '#ffb37a');
    grad.addColorStop(0.6, '#ff7a4d');
    grad.addColorStop(1, '#c94a22');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (part.kind === 'wreck') {
    // Chain link where the rope meets the ball.
    ctx.fillStyle = '#c7cdd6';
    ctx.beginPath();
    ctx.arc(p.x, p.y - r + 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrate(ctx, part) {
  const pts = part.particles;
  if (pts.length < 4) return;
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
  const inset = (p, t) => ({ x: p.x + (cx - p.x) * t, y: p.y + (cy - p.y) * t });
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  // Three deterministic warm wood tones (by part id), so a stack of
  // crates reads as separate boards instead of one flat brown mass.
  // The id is normalised because staged parts carry negative ids.
  const WOOD_TONES = ['#a4713a', '#b08248', '#8f5f30'];
  ctx.fillStyle = WOOD_TONES[((part.id % 3) + 3) % 3];
  ctx.fill();
  ctx.strokeStyle = '#6d4a22';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Inner bevel frame: a smaller quad in a lighter tone, so the face reads
  // as a framed panel instead of a flat fill.
  const b = pts.map((p) => inset(p, 0.14));
  ctx.strokeStyle = 'rgba(217, 165, 94, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(b[0].x, b[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(b[i].x, b[i].y);
  ctx.closePath();
  ctx.stroke();
  // Top-edge highlight: light along the first edge, so the crate's
  // orientation and weight read even mid-tumble.
  ctx.strokeStyle = 'rgba(255, 230, 180, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.stroke();
  // Two plank gaps across the face: lines at one and two thirds between
  // the left and right edges, so the crate reads as three stacked planks.
  ctx.strokeStyle = '#8a5c2c';
  ctx.lineWidth = 2;
  for (const t of [1 / 3, 2 / 3]) {
    const lx = pts[0].x + (pts[3].x - pts[0].x) * t;
    const ly = pts[0].y + (pts[3].y - pts[0].y) * t;
    const rx = pts[1].x + (pts[2].x - pts[1].x) * t;
    const ry = pts[1].y + (pts[2].y - pts[1].y) * t;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }
  // Cross planks.
  ctx.strokeStyle = '#8a5c2c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.stroke();
  // Four corner nails.
  ctx.fillStyle = '#5d3d1c';
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWheel(ctx, part) {
  const hub = part.hub || part.particles[0];
  const rim = part.rim || part.particles.slice(1);
  if (!hub) return;
  ctx.save();
  ctx.fillStyle = '#2c2f35';
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, part.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#17191d';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Spokes.
  ctx.strokeStyle = '#8b939f';
  ctx.lineWidth = 3;
  for (const r of rim) {
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
  }
  ctx.fillStyle = '#c7cdd6';
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAnchor(ctx, part) {
  const p = part.particles[0];
  if (!p) return;
  ctx.save();
  ctx.fillStyle = '#e8e4d8';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a3f46';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#3a3f46';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCart(ctx, world, cart) {
  const a = cart.particles[0];
  const b = cart.particles[1];
  if (!a || !b) return;
  recordTrail(cart.id, (a.x + b.x) / 2, (a.y + b.y) / 2);
  drawTrail(ctx, cart.id, '#ffd166');
  for (const wheel of cart.wheels) drawWheel(ctx, wheel);
  // Chassis: a wooden bed with a little flag.
  ctx.save();
  ctx.strokeStyle = '#b07a3f';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.strokeStyle = '#d9a55e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y - 2);
  ctx.lineTo(b.x, b.y - 2);
  ctx.stroke();
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  ctx.strokeStyle = '#e8e4d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mx, my - 4);
  ctx.lineTo(mx, my - 30);
  ctx.stroke();
  ctx.fillStyle = '#ff5d47';
  ctx.beginPath();
  ctx.moveTo(mx, my - 30);
  ctx.lineTo(mx + 18, my - 24);
  ctx.lineTo(mx, my - 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function recordTrail(id, x, y) {
  let trail = trails.get(id);
  if (!trail) {
    trail = [];
    trails.set(id, trail);
  }
  const last = trail[trail.length - 1];
  if (last && Math.hypot(last.x - x, last.y - y) < 6) return;
  trail.push({ x, y });
  if (trail.length > 14) trail.shift();
}

function drawTrail(ctx, id, color) {
  // A tapered ribbon, not a thin line: the trail widens and brightens
  // toward the moving part, so the arc reads as speed and force instead
  // of a faint scratch.
  const trail = trails.get(id);
  if (!trail || trail.length < 3) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < trail.length; i += 1) {
    const t = i / (trail.length - 1);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.08 + t * 0.47;
    ctx.lineWidth = 2 + t * 8;
    ctx.beginPath();
    ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
    ctx.lineTo(trail[i].x, trail[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDust(ctx, world) {
  for (const d of world.engine.dust) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, d.life) * 0.7;
    ctx.fillStyle = d.color;
    if (d.chip) {
      // A spinning wood chip: a thin rectangle tumbling as it flies.
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle || 0);
      ctx.fillRect(-d.size, -d.size * 0.3, d.size * 2, d.size * 0.6);
    } else {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // Shockwave rings: a thin expanding circle fading out from a hard hit.
  for (const r of world.engine.rings || []) drawImpactRing(ctx, r);
}

/** One shockwave ring: a thin expanding circle fading out from a hard hit. */
function drawImpactRing(ctx, r) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, r.life) * 0.5;
  ctx.strokeStyle = '#ffe2a0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawGrid(ctx, world) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  const step = WORLD.gridSize * 2;
  for (let x = 0; x <= WORLD.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD.height);
    ctx.stroke();
  }
  for (let y = 0; y <= WORLD.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD.width, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** One snap-target ring: the point a beam will land on, drawn as a target. */
function drawSnapRing(ctx, x, y) {
  ctx.save();
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The drag ghost: the beam about to be placed, with its length. */
function drawGhost(ctx, ghost) {
  ctx.save();
  const valid = ghost.valid;
  ctx.strokeStyle = valid ? 'rgba(255, 224, 102, 0.9)' : 'rgba(255, 93, 71, 0.9)';
  ctx.lineWidth = ghost.width || 7;
  ctx.lineCap = 'round';
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(ghost.x1, ghost.y1);
  ctx.lineTo(ghost.x2, ghost.y2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Snap-target rings: the two points the beam will land on read as
  // targets, not just dots.
  drawSnapRing(ctx, ghost.x1, ghost.y1);
  drawSnapRing(ctx, ghost.x2, ghost.y2);
  // Length + angle in a dark pill, so placement precision reads at a
  // glance: the beam's length and its angle off horizontal.
  const len = Math.round(Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1));
  const angle = Math.round(Math.atan2(ghost.y1 - ghost.y2, ghost.x2 - ghost.x1) * 180 / Math.PI);
  const label = `${len}px · ${angle}°${valid ? '' : ' — too long'}`;
  ctx.font = 'bold 13px system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const mx = (ghost.x1 + ghost.x2) / 2;
  const my = (ghost.y1 + ghost.y2) / 2 - 22;
  const pad = 8;
  const rx = mx - tw / 2 - pad;
  const ry = my - 11;
  const rw = tw + pad * 2;
  const rh = 22;
  ctx.fillStyle = 'rgba(20, 18, 42, 0.82)';
  ctx.beginPath();
  ctx.moveTo(rx + 6, ry);
  ctx.lineTo(rx + rw - 6, ry);
  ctx.arcTo(rx + rw, ry, rx + rw, ry + 6, 6);
  ctx.lineTo(rx + rw, ry + rh - 6);
  ctx.arcTo(rx + rw, ry + rh, rx + rw - 6, ry + rh, 6);
  ctx.lineTo(rx + 6, ry + rh);
  ctx.arcTo(rx, ry + rh, rx, ry + rh - 6, 6);
  ctx.lineTo(rx, ry + 6);
  ctx.arcTo(rx, ry, rx + 6, ry, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(label, mx, my + 4);
  ctx.restore();
}

export { lerp };
