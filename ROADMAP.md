# Caveria Roadmap

A living document of candidate work, ordered by rough priority. It is not a commitment:
items get promoted into implementation (one per focus) and removed or restated once
merged. Per-module details live in each `src/<module>/README.md`; optional-system rules
live in `src/features/README.md`.

## Where the game stands

Caveria is a playable voxel survival sandbox with:

- Surface and cavern biomes, caves, ores, aquifers, and biome decoration (`src/world`, `src/Biomes`)
- Three mob packs — surface wildlife, cavern creatures, desert wildlife with camel
  riding and storage (`src/entities`, `src/DesertWildlife`)
- Crafting, smelting, cooking, chest storage, farming, fishing, beds, and a
  craftable-recipe index (`src/content`, `src/gameplay`, `src/items`)
- Hunger, air, fall damage, temperature, water survival, status effects, combat,
  armor, weather, day/night, loot drops, and ambience — all versioned per-world
  feature options (`src/features`)
- Multi-world saves, title/pause menus, touch controls, settings, an Electron
  desktop build, CI, and a CPU bench suite for worldgen/lighting/meshing

## Priorities

### P1 — World structures (exploration payoff)

Terrain is currently pure noise plus biome decorators; nothing in the world rewards
walking somewhere new. Add a small set of deterministic, seed-stable structures:

- Surface ruins, sunken sites, and buried vaults; a rare dungeon or mineshaft tier
  for the cavern layer.
- Structure chests pull from existing loot tables (`src/content/loot/`), so loot
  rules, `loot-drops`, and storage options keep working unchanged.
- Placement runs inside `TerrainGen`/`ChunkPipeline` so synchronous and worker
  generation agree (same constraint as biome selection, see the biome checklist in
  `src/features/README.md`).
- Structure presence is a per-world option gated with dynamic import, following the
  extension checklist in `src/features/README.md` (profile v15, migration defaults,
  dormant state, enabled/disabled tests).

Why first: it reuses mature systems (loot, chests, feature profiles, worldgen tests)
and unlocks the biggest visible gameplay gap.

### P2 — Browser performance harness (close the documented gap)

`AGENTS.md` and `src/features/README.md` both state that frame-time and heap claims
remain qualitative: `npm run bench` runs headless in Node and covers CPU worldgen,
lighting, and meshing only.

- A browser capture path for frame time, long frames, and heap during representative
  play (spawn, sprint across chunk boundaries, mine, open inventory).
- Optional before/after captures for disabled-feature off-path claims, so the
  feature cost contract stops relying on profiling folklore.
- Keep benchmarks informational per `AGENTS.md`: no CI pass/fail thresholds.

Why high: every future feature (especially structures) touches the hot path; a
measured baseline makes those PRs reviewable.

### P3 — Progression and stakes

- **Advancements/statistics**: a small, typed advancement catalog (mining, crafting,
  biome visits, mob kills) with a toast + pause-screen list, persisted per world
  alongside the feature profile. No existing subsystem covers goals or stats.
- **Death stakes option**: an inventory consequence rule (`keepInventory` or
  drop-on-death) as a per-world mechanic. Death currently resets position with no
  inventory change; whichever default is chosen is a product decision, documented
  like the opt-out compatibility policy in `src/features/README.md`.

### P4 — Navigation and exploration UX

- **Map/compass/cartography**: item-based minimap or held map, plus a compass that
  points at spawn or a lodestone-style anchor. Depends on structures for interesting
  destinations, so it follows P1.
- **Waypoint/beacon marker**: low-cost player-placed marker visible at distance.

### P5 — Deeper survival systems (later)

- **Trading/NPC settlements**: villagers or wanderers with typed trade tables;
  depends on P1 structures for placement.
- **Enchanting/upgrade layer**: uses existing tool tiers and durability as input.
- **Boss/rare encounters**: a structured-dungeon payoff mob with its own loot tier.

## Explicit non-goals (for now)

- Multiplayer/networking — saves are single-player `localStorage` per world.
- New dimensions — cavern layer already provides the "second world" loop.
- Mobile app stores — touch controls ship in the browser and desktop builds already.

## How to pick the next item

1. Choose one P-level item; do not start two large systems at once.
2. For anything touching world options or saved state, follow the design contract and
   acceptance checklist in `src/features/README.md`.
3. Tests cover enabled and disabled behavior; `npm run check` must pass
   (typecheck + tests + build).
4. Update this file when the item is promoted or descopes.
