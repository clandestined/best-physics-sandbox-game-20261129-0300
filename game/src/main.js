// Tumbleyard — the entry point. One job: wire the world, the renderer, the
// input and the HUD together, run the fixed-step loop, and stage screenshot
// scenes when the page is opened with ?shot=.

import { TOOLS } from './config.js';
import { makeWorld, stepWorld, budgetLeft, clearPlayerParts, dropBoulder, dropWreckingBall, quake, restoreBuild, snapshotBuild, undoLastPart } from './world.js';
import { drawScene } from './render.js';
import { bindInput, makeInput } from './input.js';
import { ensureAudio, isMuted, playCreak, playRumble, playSnap, playThud, playWin, toggleMute } from './audio.js';
import { stageShot } from './scenes.js';

const STEP = 1 / 60;
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1);

// The live state: input handlers close over `state`, so switching challenges
// swaps the world without re-binding listeners (which would stack them).
const state = { world: null, input: null };
let ui;
let slowmoTimer = 0;
let lastWinState = false;

/** What a beam snapping sounds and feels like. */
function onBreak(constraint, x, y) {
  playSnap();
  if (Math.random() < 0.5) playCreak();
  if (state.world.engine.shake > 10) slowmoTimer = 0.5;
}

/** The HUD the input module calls back into. */
function makeUi() {
  const toolButtons = [...document.querySelectorAll('[data-tool]')];
  return {
    selectTool(id) {
      toolButtons.forEach((button) => button.classList.toggle('active', button.dataset.tool === id));
      const tool = TOOLS.find((t) => t.id === id);
      const hint = document.getElementById('tool-hint');
      if (hint && tool) hint.textContent = `${tool.label} — ${tool.hint}`;
    },
    setPaused(paused) {
      document.getElementById('btn-pause').textContent = paused ? '▶ Resume' : '⏸ Pause';
    },
    setDriving(driving) {
      const button = document.getElementById('btn-go');
      if (button) button.textContent = driving ? '● Driving…' : '▶ GO';
    },
    setMuted(muted) {
      document.getElementById('btn-sound').textContent = muted ? '🔇' : '🔊';
    },
    refresh() {
      updateHud();
    },
  };
}

function updateHud() {
  const world = state.world;
  const budget = budgetLeft(world);
  const budgetEl = document.getElementById('budget');
  const usedEl = document.getElementById('parts-used');
  if (world.challengeId === 'demo') {
    // Demolition has no build budget: "0 left | Used: 0" next to
    // "Ball (2 left)" is redundant noise, so hide both pills.
    budgetEl.style.display = 'none';
    usedEl.style.display = 'none';
  } else {
    budgetEl.style.display = '';
    usedEl.style.display = '';
    budgetEl.textContent = budget === Infinity ? '∞' : `${budget} left`;
    usedEl.textContent = `Used: ${world.partsUsed}`;
  }
  document.getElementById('mayhem').textContent = `Mayhem: ${world.mayhem}`;
  const stars = world.bestStars[world.challengeId] || 0;
  document.getElementById('stars').textContent = `★`.repeat(stars) + `☆`.repeat(Math.max(0, 3 - stars));
  document.getElementById('challenge-goal').textContent = world.challenge.goal;
  const messageEl = document.getElementById('message');
  if (world.messageTimer > 0 && world.message) {
    messageEl.textContent = world.message;
    messageEl.classList.remove('hidden');
  } else {
    messageEl.classList.add('hidden');
  }
  const goButton = document.getElementById('btn-go');
  goButton.classList.toggle('hidden', world.challengeId !== 'bridge');
  const ballButton = document.getElementById('btn-ball');
  ballButton.classList.toggle('hidden', world.challengeId !== 'demo');
  const repairButton = document.getElementById('btn-repair');
  repairButton.disabled = !world.buildSnapshot;
  const undoButton = document.getElementById('btn-undo');
  // Demolition has a 0 budget: the player can never place a part there,
  // so Undo must never look active in it — staged demo parts (or a
  // leftover id > 0 part) used to enable it.
  undoButton.disabled = world.challenge.budget === 0 || !world.parts.some((part) => part.id > 0);
  if (world.challengeId === 'demo') {
    ballButton.textContent = `💣 Ball (${world.ballsLeft} left)`;
    ballButton.disabled = world.ballsLeft <= 0;
  }
  const winBanner = document.getElementById('win-banner');
  if (world.won) {
    winBanner.classList.remove('hidden');
    document.getElementById('win-stars').textContent = '★'.repeat(world.stars) + '☆'.repeat(3 - world.stars);
    document.getElementById('win-text').textContent = world.message;
    if (!lastWinState) playWin();
  } else {
    winBanner.classList.add('hidden');
  }
  lastWinState = world.won;
}

/** Rebuild the world for a challenge tab. */
function switchChallenge(challengeId) {
  state.world = makeWorld(challengeId, seed);
  state.input = makeInput();
  document.querySelectorAll('[data-challenge]').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.challenge === challengeId);
  });
  ui.selectTool('beam');
  ui.setDriving(false);
  ui.setPaused(false);
  updateHud();
}

function bindChrome() {
  document.querySelectorAll('[data-challenge]').forEach((tab) => {
    tab.addEventListener('click', () => {
      ensureAudio();
      switchChallenge(tab.dataset.challenge);
    });
  });
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.addEventListener('click', () => {
      ensureAudio();
      state.input.tool = button.dataset.tool;
      ui.selectTool(button.dataset.tool);
    });
  });
  document.getElementById('btn-go').addEventListener('click', () => {
    ensureAudio();
    snapshotBuild(state.world);
    state.world.driving = true;
    ui.setDriving(true);
  });
  document.getElementById('btn-ball').addEventListener('click', () => {
    ensureAudio();
    snapshotBuild(state.world);
    dropWreckingBall(state.world);
  });
  document.getElementById('btn-quake').addEventListener('click', () => {
    ensureAudio();
    snapshotBuild(state.world);
    quake(state.world);
    playRumble();
  });
  document.getElementById('btn-boulder').addEventListener('click', () => {
    ensureAudio();
    snapshotBuild(state.world);
    dropBoulder(state.world);
    playThud(0.7);
  });
  document.getElementById('btn-clear').addEventListener('click', () => {
    clearPlayerParts(state.world);
    updateHud();
  });
  document.getElementById('btn-repair').addEventListener('click', () => {
    ensureAudio();
    if (restoreBuild(state.world)) updateHud();
  });
  document.getElementById('btn-undo').addEventListener('click', () => {
    ensureAudio();
    if (undoLastPart(state.world)) updateHud();
  });
  document.getElementById('btn-pause').addEventListener('click', () => {
    state.world.paused = !state.world.paused;
    ui.setPaused(state.world.paused);
  });
  document.getElementById('btn-sound').addEventListener('click', () => {
    ensureAudio();
    ui.setMuted(toggleMute());
  });
  document.getElementById('btn-reset').addEventListener('click', () => {
    switchChallenge(state.world.challengeId);
  });
  document.getElementById('btn-help').addEventListener('click', () => {
    document.getElementById('help-overlay').classList.remove('hidden');
  });
  document.getElementById('btn-close-help').addEventListener('click', () => {
    document.getElementById('help-overlay').classList.add('hidden');
  });
  document.getElementById('btn-next').addEventListener('click', () => {
    const order = ['bridge', 'tower', 'demo', 'yard'];
    const next = order[(order.indexOf(state.world.challengeId) + 1) % order.length];
    switchChallenge(next);
  });
  document.getElementById('btn-again').addEventListener('click', () => {
    switchChallenge(state.world.challengeId);
  });
}

/** The fixed-step loop: same physics whatever the frame rate. */
function startLoop() {
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (slowmoTimer > 0) {
      slowmoTimer -= dt;
      dt *= 0.35;
    }
    accumulator += dt;
    while (accumulator >= STEP) {
      stepWorld(state.world, STEP, onBreak);
      accumulator -= STEP;
    }
    drawScene(ctx, state.world, { ghost: state.input.ghost, showGrid: state.input.showGrid });
    updateHud();
  }
  requestAnimationFrame(frame);
}

function boot() {
  ui = makeUi();
  if (shotName) {
    // Screenshot mode: stage the scene, draw one frame, stop. The page
    // title signals the shot is ready for the screenshot tool.
    const staged = stageShot(shotName, seed);
    state.world = staged.world;
    state.input = makeInput();
    state.input.showGrid = staged.view.showGrid;
    state.input.ghost = staged.view.ghost || null;
    state.input.tool = shotName === 'build' ? 'beam' : state.input.tool;
    drawScene(ctx, state.world, { ghost: state.input.ghost, showGrid: state.input.showGrid, zoom: staged.view.zoom });
    ui.selectTool(state.input.tool);
    // The staged world's challenge tab is the active one: the HTML default
    // is always Gap Bridge, which was wrong in the tower and yard shots.
    document.querySelectorAll('[data-challenge]').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.challenge === state.world.challengeId);
    });
    updateHud();
    // In shot mode the top message box only repeats the goal text that
    // is already in the bottom bar: hide it so the canvas is clean.
    const messageEl = document.getElementById('message');
    if (messageEl) messageEl.style.display = 'none';
    document.title = 'shot-ready';
    return;
  }
  state.world = makeWorld('bridge', seed);
  state.input = makeInput();
  bindInput(canvas, state, ui);
  bindChrome();
  ui.selectTool('beam');
  ui.setMuted(isMuted());
  updateHud();
  startLoop();
}

boot();
