# Solstice Labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/wwwaang3/makefun-maze-solstice-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/wwwaang3/makefun-maze-solstice-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Entered for the [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) bounty on make.fun.

**Solstice Labyrinth** is a zero-dependency, offline-ready HTML5 2.5D textured raycasted first-person maze game paired with a live illuminated parchment cartography automap.

Navigate three escalating architectural Wings of an ancient celestial observatory, attune the Sun Seals, operate Bronze Sluice Gates, breach 1-tile stone partitions with **Prism Phase**, trace corridors with the **Aether Compass**, avoid patrolling **Bronze Sentinels**, and unlock the **Astrolabe Exit Archway**.

## Features & Progression
- **Three Architectural Wings**:
  - **Wing I · Sunlit Atrium (`15x15`)**: Golden limestone masonry, volumetric clerestory sunbeams, 2 Sun Seals, and Prism-Rift shortcut walls.
  - **Wing II · Tidewater Cloister (`19x19`)**: Twilight verdigris-slate vaults, Bronze Sluice Gate & Lever mechanisms, and patrolling Bronze Sentinels with floor-projected sight-cones.
  - **Wing III · Obsidian Orrery (`23x23`)**: Molten-amber inlaid volcanic basalt chambers, 3 Sun Seals, dual Sluice Gates, multiple Sentinels, and high-stakes route optimization.
- **Illuminated Parchment Cartography Automap**:
  - Live auto-filling vellum map beside the 3D viewport plus a full-screen `[M]` Architect's Blueprint Folio with ornate compass rose, sepia fog-of-war, breadcrumb trail, and click-to-step navigation.
- **Tactical Tools & Route Depth**:
  - **`[Space]` Aether Compass**: Projects a luminous golden floor guide along the optimal BFS path toward the nearest unattuned Sun Seal or unlocked Exit.
  - **`[E]` Prism Phase**: Shatters a permanent shimmering cyan crystal rift directly through a targeted 1-tile interior stone partition to open route-changing shortcuts.
  - **`[C]` / Right-Click Chalk Signet**: Etches scarlet `×` (Dead End) or teal `◆` (Waypoint) markings directly onto 3D stone walls and the parchment folio.
  - **Dead-End Echo**: Acoustic & visual vignette cue alerting you when stepping toward a sealed cul-de-sac alcove.
- **Victory Cartographer's Ledger**:
  - Compares **Your Route** against the **Optimal BFS Route** across all three Wings with time, step par, penalties, efficiency percentage, and final grade (`S` / `A` / `B` / `C`).

## Controls
- `W` / `↑`, `S` / `↓`: Move forward / backward
- `A` / `←`, `D` / `→`: Turn smoothly (plus `Shift + A/D` to strafe, or drag horizontally on the 3D canvas to look)
- `Space`: Cast Aether Compass
- `E`: Trigger Prism Phase through a faced 1-tile interior wall
- `C` or Right-Click: Etch / cycle Chalk Signet on faced wall
- `M`: Toggle full-screen Architect's Blueprint Folio
- `R`: Restart current expedition seed
- `N`: Start a new seed (or switch to Daily Seed)
- Click adjacent discovered tiles on the parchment map to step there automatically

## Architecture
- `game/index.html` — Semantic full-viewport layout splitting the 3D raycasted stage and the Cartographer's Folio panel
- `game/styles.css` — Antique brass, dark bronze, and cream vellum design system
- `game/src/main.js` — `SolsticeLabyrinthApp` simulation/render loop, Wing transitions, deterministic seeding, and state snapshots
- `game/src/maze-generator.js` — Seeded braided recursive backtracker, Sluice Gate + Lever placement, Prism shortcut validation, dead-end tagging, and exact optimal BFS route solver
- `game/src/textures.js` — Procedural `128x128` offscreen canvas masonry, floor, ceiling, Prism wall, Sluice portcullis, and Astrolabe Exit textures
- `game/src/raycaster.js` — High-DPI `ImageData` DDA raycaster with textured floors/ceilings, volumetric light shafts, z-buffered 3D floor compass & Sentinel cones, wall chalk decals, and depth-sorted billboard sprites
- `game/src/cartography-map.js` — Parchment automap renderer with sepia fog-of-war, compass rose, interactive hover/click navigation, and `[M]` full Blueprint Folio view
- `game/src/tools-mechanics.js` — Aether Compass, Prism Phase wall breaching, Chalk Signets, and Dead-End Echo detection
- `game/src/sentinels-hazards.js` — Bronze Sentinel patrol kinematics, line-of-sight beam hits, Sluice Lever activation, and time/step penalties
- `game/src/input-controller.js` — Keyboard, mouse-drag look, and parchment click controller
- `game/src/audio-synth.js` — Offline Web Audio procedural sound effects
- `game/src/hud-ledger.js` — Telemetry strip, compact expedition log, and Victory Cartographer's Ledger route comparison

## Running Locally & Packaging
```bash
node serve.ts
# Open http://127.0.0.1:8080 in Chrome

mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
