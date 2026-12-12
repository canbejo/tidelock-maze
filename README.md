[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/canbejo/tidelock-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/canbejo/tidelock-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Built for [make.fun](https://make.fun/bounty/best-maze-game-20261212-1200).

# TIDELOCK — Flood the Maze, Float the Bridge, Reach the Beacon

**TIDELOCK** is a sunlit hydraulic maze puzzle game built with vanilla HTML5 Canvas, ES modules, and procedural WebAudio synthesis (100% static and offline, zero external assets or fonts).

## Core Causal Mechanic

Every chamber revolves around one clear hydraulic chain:

1. **Pull a Sluice Lever** (`E`, `Space`, or click adjacent lever) to toggle the chamber between **FLOODED** and **DRAINED**.
2. **Water Rises & Currents Flow**:
   - **FLOODED**: Bright aqua water rushes through carved aqueduct channels. You swim fast and currents push you along their directional arrows (you cannot swim directly upstream). Swimming drains your **Oxygen** meter—step onto dry sandstone, sluice platforms, or bubbling **Air Vents** to refill. Running out of air washes you back to your last dry tile with a **+5s** time penalty.
   - **DRAINED**: Channels empty into slow, walkable wet mud that lets you traverse in **any** direction (even upstream against flow arrows) with full oxygen.
3. **Floating Bridges Rise or Sink**:
   - **FLOODED**: Buoyant pontoon bridges rise flush with the stone corridors and become **passable**.
   - **DRAINED**: Bridges sink deep into their cistern pits and lock shut.
4. **Reach the Gold Exit Beacon**: Claim up to 3 optional **Tide Pearls** per chamber, fill out your live exploration chart, and reach the radiant **EXIT** beacon to beat par time and earn 3 stars.

## Features

- **18 Deterministic Chambers**: Procedurally carved from fixed chamber seeds with escalating grid dimensions (`13x9` up to `23x15`), more sluices, floating bridges, counter-flowing currents, and air vents. Every chamber is verified solvable via exact `(x, y, water-state, oxygen)` BFS and strictly requires flooding to reach the exit.
- **Live Exploration Chart**: Minimap fills in dynamically as you explore, showing explored percentage, breadcrumb route, sluice levers, bridges, tide pearls, coral player marker, and the Exit Beacon once sighted. Press `Tab` or click the chart to open the full Cartographer Chart overlay.
- **Timed & Counted Runs**: Real-time HUD tracking Chamber Name, Tide State (`FLOODED` / `DRAINED`), Timer, Steps, Tide Pearls (`x/3`), Oxygen gauge, and Sluice Pulls. Campaign unlocks and best times per chamber persist in `localStorage`.
- **Procedural WebAudio Soundscape**: Synthesized splashes, bronze lever clunks, hydraulic surges, mud footsteps, oxygen vent bubbles, pearl chimes, and victory fanfare—with instant mute toggle (`M`).
- **Deterministic Screenshot States**: Supports `?shot=play|start|map|end&seed=7` for exact, reproducible browser captures.

## Controls

| Input | Action |
|---|---|
| `W A S D` or Arrow Keys | Move / swim tile-to-tile |
| `E` or `Space` | Pull nearby sluice lever (or start / advance chamber) |
| Mouse Click | Click adjacent tile to move, click adjacent sluice lever, or click UI buttons |
| `Tab` | Toggle expanded Cartographer Chart |
| `P` or `Esc` | Pause / resume |
| `R` | Restart current chamber |
| `H` | Toggle help overlay |
| `M` | Mute / unmute procedural WebAudio |

## Source Layout

- `game/index.html` — Static HTML shell and canvas viewport.
- `game/styles.css` — Full-viewport responsive styling.
- `game/src/seeded-rng.js` — Deterministic PRNG and hashing utilities.
- `game/src/campaign.js` — 18 chamber specifications, star scoring, and `localStorage` persistence.
- `game/src/maze-generator.js` — Procedural maze carver, directional channel layout, and exact-physics BFS solvability verifier.
- `game/src/floodgate-system.js` — Tide water levels, current push physics, oxygen drain/wash-back, dead-end sensing, and particles.
- `game/src/minimap.js` — Progressive exploration tracker and live/expanded chart renderer.
- `game/src/renderer.js` — 2D Canvas renderer for sunlit sandstone walls, aqua channels, floating bridges, HUD, causal callouts, and overlays.
- `game/src/audio-synth.js` — Procedural WebAudio synthesizer.
- `game/src/input-controls.js` — Keyboard and mouse controller.
- `game/src/shot-presets.js` — Deterministic `?shot=` preset builder.
- `game/src/main.js` — Main game loop and state orchestration.
- `main.ts` — Node 22 packager that copies `game/` and `screenshots/` and writes `dossier.json` via `vendor/makefun-game.ts`.
- `serve.ts` — Local static server (`node serve.ts`).

## Running Locally

```bash
node serve.ts
# Open http://localhost:8080
```

## Packaging Dossier

```bash
mkdir -p /tmp/out-maze
MAKEFUN_OUTPUT_DIR=/tmp/out-maze node main.ts
```

## License

MIT — see [LICENSE](./LICENSE).
