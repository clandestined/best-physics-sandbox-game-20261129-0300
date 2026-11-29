// Tumbleyard — sound, synthesized live with WebAudio. No audio files: every
// thud, creak and chime is an oscillator or a burst of noise, built in code.

import { SOUNDS } from './config.js';

let audioCtx = null;
let masterGain = null;
let muted = false;

/** Start the audio graph on the first user gesture (browsers demand one). */
export function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = SOUNDS.masterVolume;
    masterGain.connect(audioCtx.destination);
  } catch {
    audioCtx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (masterGain) masterGain.gain.value = muted ? 0 : SOUNDS.masterVolume;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, duration, type, volume, slideTo) {
  if (!audioCtx || !masterGain || muted) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function noiseBurst(duration, volume, lowFreq) {
  if (!audioCtx || !masterGain || muted) return;
  const now = audioCtx.currentTime;
  const length = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowFreq || 800;
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  source.start(now);
}

/** A heavy landing or a boulder hit; `strength` 0..1. */
export function playThud(strength) {
  tone(90 - strength * 30, 0.16, 'sine', 0.25 + strength * 0.4, 40);
  noiseBurst(0.1, 0.12 + strength * 0.2, 400);
}

/** Wood under strain: a short rising creak. */
export function playCreak() {
  tone(180 + Math.random() * 120, 0.18, 'sawtooth', 0.05, 320 + Math.random() * 120);
}

/** A beam snapping: a woody crack. */
export function playSnap() {
  noiseBurst(0.08, 0.3, 2400);
  tone(320, 0.07, 'square', 0.08, 90);
}

/** A soft click for placing a part. */
export function playPlace() {
  tone(520, 0.06, 'triangle', 0.12, 700);
}

/** A small clink for steel or a wheel. */
export function playClink() {
  tone(1180, 0.09, 'triangle', 0.1, 900);
  tone(1760, 0.06, 'sine', 0.05, 1500);
}

/** The win fanfare: three rising notes. */
export function playWin() {
  tone(523, 0.18, 'triangle', 0.18);
  setTimeout(() => tone(659, 0.18, 'triangle', 0.18), 140);
  setTimeout(() => tone(784, 0.32, 'triangle', 0.2), 280);
}

/** The quake rumble. */
export function playRumble() {
  noiseBurst(0.7, 0.25, 220);
  tone(55, 0.7, 'sine', 0.2, 35);
}
