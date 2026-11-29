// Tumbleyard — seeded random numbers, so a screenshot scene always stages the same way.

/** Mulberry32: a small deterministic generator. `seed` is any integer. */
export function makeRng(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] from `rng`. */
export function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Pick one item from `items` using `rng`. */
export function randomPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
