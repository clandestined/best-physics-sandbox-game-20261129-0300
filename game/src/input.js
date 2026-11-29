// Tumbleyard — input: mouse building, keyboard shortcuts, toolbar wiring.
// One job: turn pointer and key events into parts in the world, with snapping
// and a ghost preview so placement feels precise.

import { TOOLS, WORLD } from './config.js';
import { budgetLeft, clearPlayerParts, dropBoulder, dropWreckingBall, nearestParticle, partAt, quake, restoreBuild, snapshotBuild, undoLastPart } from './world.js';
import { makeAnchor, makeBall, makeBeam, makeCrate, makePlank, makeRope, makeSpring, makeSteelBeam, makeWheel } from './parts.js';
import { removePart } from './physics.js';
import { ensureAudio, playClink, playPlace, playRumble, playSnap, toggleMute } from './audio.js';

/** The live input state the main loop reads (ghost preview, drag, tool). */
export function makeInput() {
  return {
    tool: 'beam',
    dragging: false,
    dragStart: null,
    dragCurrent: null,
    ghost: null,
    showGrid: true,
    mouse: { x: 0, y: 0, inside: false },
  };
}

function snapToGrid(value) {
  return Math.round(value / WORLD.gridSize) * WORLD.gridSize;
}

function toolDef(id) {
  return TOOLS.find((t) => t.id === id) || TOOLS[0];
}

/** Place one part of the current tool at (x, y); returns the part or null. */
export function placeAt(world, input, x, y) {
  const tool = toolDef(input.tool);
  if (tool.cost > 0 && budgetLeft(world) < tool.cost) {
    world.message = 'Out of parts! Clear some or reset the challenge.';
    world.messageTimer = 3;
    return null;
  }
  let part = null;
  const snapped = nearestParticle(world, x, y, WORLD.snapRadius);
  const px = snapped ? snapped.x : snapToGrid(x);
  const py = snapped ? snapped.y : snapToGrid(y);
  const engine = world.engine;
  switch (input.tool) {
    case 'wheel':
      // Motor wheels: a player-placed wheel spins on its own, so the player
      // can build a vehicle that drives itself in the free yard.
      part = makeWheel(engine, px, py, 24, true);
      break;
    case 'ball':
      part = makeBall(engine, px, py, 16);
      break;
    case 'crate':
      part = makeCrate(engine, px, py, 44);
      break;
    case 'anchor':
      part = makeAnchor(engine, px, py);
      break;
    default:
      return null;
  }
  world.parts.push(part);
  world.partsUsed += tool.cost;
  world.buildDirty = true;
  playPlace();
  return part;
}

/** Finish a drag: lay the beam/rope/spring between drag start and end. */
export function finishDrag(world, input, x, y) {
  const start = input.dragStart;
  if (!start) return null;
  const tool = toolDef(input.tool);
  const snapA = nearestParticle(world, start.x, start.y, WORLD.snapRadius);
  const snapB = nearestParticle(world, x, y, WORLD.snapRadius);
  const x1 = snapA ? snapA.x : snapToGrid(start.x);
  const y1 = snapA ? snapA.y : snapToGrid(start.y);
  const x2 = snapB ? snapB.x : snapToGrid(x);
  const y2 = snapB ? snapB.y : snapToGrid(y);
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length < WORLD.minBeamLength || length > WORLD.maxBeamLength) {
    world.message = length > WORLD.maxBeamLength ? 'Too long — keep beams under 240px.' : 'Too short — drag a little further.';
    world.messageTimer = 2.5;
    return null;
  }
  if (tool.cost > 0 && budgetLeft(world) < tool.cost) {
    world.message = 'Out of parts! Clear some or reset the challenge.';
    world.messageTimer = 3;
    return null;
  }
  const engine = world.engine;
  let part = null;
  if (input.tool === 'beam') part = makeBeam(engine, x1, y1, x2, y2, 'wood', snapA, snapB);
  else if (input.tool === 'steel') part = makeSteelBeam(engine, x1, y1, x2, y2, snapA, snapB);
  else if (input.tool === 'plank') part = makePlank(engine, x1, y1, x2, y2, snapA, snapB);
  else if (input.tool === 'rope') part = makeRope(engine, x1, y1, x2, y2, snapA, snapB);
  else if (input.tool === 'spring') part = makeSpring(engine, x1, y1, x2, y2, snapA, snapB);
  if (!part) return null;
  world.parts.push(part);
  world.partsUsed += tool.cost;
  world.buildDirty = true;
  playPlace();
  return part;
}

/** Update the ghost preview while dragging. */
export function updateGhost(world, input) {
  if (!input.dragging || !input.dragStart || !input.dragCurrent) {
    input.ghost = null;
    return;
  }
  const start = input.dragStart;
  const cur = input.dragCurrent;
  const snapA = nearestParticle(world, start.x, start.y, WORLD.snapRadius);
  const snapB = nearestParticle(world, cur.x, cur.y, WORLD.snapRadius);
  const x1 = snapA ? snapA.x : snapToGrid(start.x);
  const y1 = snapA ? snapA.y : snapToGrid(start.y);
  const x2 = snapB ? snapB.x : snapToGrid(cur.x);
  const y2 = snapB ? snapB.y : snapToGrid(cur.y);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const tool = toolDef(input.tool);
  input.ghost = {
    x1, y1, x2, y2,
    width: tool.id === 'plank' ? 16 : tool.id === 'rope' ? 3 : 7,
    valid: length >= WORLD.minBeamLength && length <= WORLD.maxBeamLength,
  };
}

const DRAG_TOOLS = new Set(['beam', 'steel', 'plank', 'rope', 'spring']);

/** Wire the canvas and the toolbar buttons to the world. `state` holds the
 *  live world and input, so switching challenges swaps them without
 *  re-binding listeners (which would stack). */
export function bindInput(canvas, state, ui) {
  const toWorld = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((event.clientY - rect.top) / rect.height) * WORLD.height,
    };
  };

  canvas.addEventListener('pointerdown', (event) => {
    ensureAudio();
    const world = state.world;
    const input = state.input;
    const pos = toWorld(event);
    if (input.tool === 'erase') {
      const part = partAt(world, pos.x, pos.y);
      if (part) {
        removePart(world.engine, part.id);
        world.parts = world.parts.filter((p) => p !== part);
        // Anchor pins are free (cost 0), so erasing one must not refund a
        // part from the budget: only a costed part reduces Used.
        if (part.kind !== 'anchor') world.partsUsed = Math.max(0, world.partsUsed - 1);
        world.buildDirty = true;
        playSnap();
      }
      return;
    }
    if (DRAG_TOOLS.has(input.tool)) {
      input.dragging = true;
      input.dragStart = pos;
      input.dragCurrent = pos;
      updateGhost(world, input);
    } else {
      placeAt(world, input, pos.x, pos.y);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const input = state.input;
    const pos = toWorld(event);
    input.mouse = { x: pos.x, y: pos.y, inside: true };
    if (input.dragging) {
      input.dragCurrent = pos;
      updateGhost(state.world, input);
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    const input = state.input;
    if (!input.dragging) return;
    const pos = toWorld(event);
    finishDrag(state.world, input, pos.x, pos.y);
    input.dragging = false;
    input.dragStart = null;
    input.dragCurrent = null;
    input.ghost = null;
  });

  canvas.addEventListener('pointerleave', () => {
    state.input.mouse.inside = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    const world = state.world;
    const input = state.input;
    const key = event.key.toLowerCase();
    const tool = TOOLS.find((t) => t.key === key);
    if (tool) {
      input.tool = tool.id;
      ui.selectTool(tool.id);
      return;
    }
    if (key === ' ') {
      event.preventDefault();
      world.paused = !world.paused;
      ui.setPaused(world.paused);
    } else if (key === 'g') {
      input.showGrid = !input.showGrid;
    } else if (key === 'c') {
      clearPlayerParts(world);
      ui.refresh();
    } else if (key === 'q') {
      snapshotBuild(world);
      quake(world);
      playRumble();
    } else if (key === 'b') {
      snapshotBuild(world);
      if (world.challengeId === 'demo') dropWreckingBall(world);
      else dropBoulder(world);
      playClink();
    } else if (key === 'm') {
      ui.setMuted(toggleMute());
    } else if (key === 'u') {
      if (undoLastPart(world)) ui.refresh();
    } else if (key === 'r') {
      if (restoreBuild(world)) ui.refresh();
    } else if (key === 'enter' && world.challengeId === 'bridge') {
      snapshotBuild(world);
      world.driving = true;
      ui.setDriving(true);
    }
  });
}
