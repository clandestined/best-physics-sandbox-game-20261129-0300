# Tumbleyard — Build it. Break it. Beat it.

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/clandestined/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/clandestined/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun)

A 2D physics sandbox game, built for the [make.fun](https://make.fun) bounty
**[best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)**.
It runs in a desktop browser from static files, with no network requests, and
is played with keyboard and mouse.

## The game

Build structures and vehicles from wood, steel, rope, springs, wheels, balls
and crates — then test them until they break. Beams glow amber, then red, as
they strain; snap one and the whole structure comes down in dust and slow
motion. A verlet physics engine written for this game (points, constraints,
collisions — no library) makes every collapse feel heavy.

Four ways to play:

- **🌉 Gap Bridge** — span the chasm with 14 parts and drive the cart to the flag.
- **🗼 Sky Tower** — build a tower that reaches the star line and holds for 3 seconds, against the wind.
- **💣 Demolition** — three wrecking balls against a castle. Bring it below half its height.
- **🏖️ Free Yard** — build anything, then quake it and drop boulders on it.

## Play it

```sh
node serve.ts
# then open http://localhost:8080
```

Drag to lay beams, ropes and springs (ends snap to joints and anchor pins);
click to drop wheels, balls and crates. Keys: `1–0` pick a part, `Space` pause,
`G` grid, `C` clear, `Q` quake, `B` boulder, `M` mute, `Enter` drive the cart.

## Layout

- `game/` — the playable game as static files (`index.html` + `src/*.js`).
  - `src/physics.js` — the verlet engine: particles, constraints, collisions.
  - `src/parts.js` — the parts: beams, planks, wheels, ropes, springs, crates, cart.
  - `src/world.js` — terrain, challenges, scoring and win checks.
  - `src/render.js` — canvas drawing: dusk sky, textured materials, stress colour.
  - `src/input.js` — mouse building with snapping, keyboard shortcuts.
  - `src/audio.js` — WebAudio synth sounds (no audio files).
  - `src/scenes.js` — deterministic screenshot scenes (`?shot=cover|collapse|flight|build`).
  - `src/config.js` — materials, parts, challenges. `src/random.js` — seeded RNG.
- `screenshots/` — four real renders of the game's own code.
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` with the vendored make.fun library.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## License

MIT. See [LICENSE](LICENSE).
