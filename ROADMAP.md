# Caveria Roadmap

A living document of candidate work, ordered by rough priority. It is not a commitment:
items get promoted into implementation (one per focus) and removed or restated once
merged. Per-module details live in each `src/<module>/README.md`; optional-system rules
live in `src/features/README.md`.

> **Content direction:** the game has no established fantasy theme yet, so new content
> stays theme-neutral (generic structures, creatures, and supplies) until a direction is
> chosen. See `AGENTS.md`.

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

### P1 — World structures (shipped)

Implemented as the `structures` world mechanic (profile v15): deterministic surface
ruins and buried vaults with one-time loot caches, dynamically loaded in `src/Structures/`
and documented in `src/features/README.md`. Follow-up ideas if exploration needs more
depth: a rare cavern-tier site, structure variants per biome, and map/compass support
for finding them (see P4).

### P2 — Browser performance harness (shipped)

Implemented as the URL-gated `?perfCapture` harness (`src/perf/`, guide in
`bench/browser/README.md`): frame pacing, main-thread work, long frames, and heap during
idle, sprint, block-edit, and inventory phases — manual (F8) or scripted. Informational
like `npm run bench`, with no CI thresholds; `AGENTS.md` and the feature cost notes now
point at it. Possible follow-ups: GPU timer queries and an automated headless-Chromium
runner.

### P3 — Progression and stakes (shipped)

Both halves landed: the `keep-inventory` death-stakes mechanic (profile v16 — on by
default to preserve existing behavior; off spills inventory and equipped armor at the
death point, independent of the loot rule) and typed advancements (profile v17 — a
14-entry catalog across mining, crafting, biome visits, and combat, with unlock
toasts, a pause-screen list, and per-world persistence that retains earned IDs as
dormant data while the mechanic is off), both documented in `src/features/README.md`.
Possible follow-ups: statistics counters (blocks mined, distance walked), per-species
kill advancements, furnace smelting counting as crafting, and a dedicated
advancements screen instead of the pause-menu list.

### P4 — Navigation and exploration UX (shipped)

Implemented as the `navigation` world mechanic (profile v18): a compass with a
heading needle (spawn, retargeting to the waypoint), a held-map surface minimap with
spawn/waypoint markers, and a reusable waypoint beacon whose amber beam is visible at
distance — items and recipes are ordinary content, HUD and beam load dynamically only
while the mechanic is on, and the waypoint persists per world (dormant while off), all
documented in `src/features/README.md`. A follow-up pass added generation-gated
structure icons (ruin and vault markers) to the held-map minimap: seed-derived and
revealed only once the world has stamped the site's chunks, behind an explicit
structures dependency. Possible follow-ups: a lodestone-style anchor block that
rebinds the compass, held-map "parchment" fog-of-war, and multiple named waypoints.

### P5 — Deeper survival systems (shipped)

All three landed as per-world mechanics (profiles v19–v21, on by default): the
`trading` wanderer NPC with typed trade tables anchored to surface ruins, the
`enchanting` table layer that takes tool tiers and durability as repair/upgrade/enchant
inputs (per-stack enchantments sanitized on load), and the `bosses` Vault Sentinel — a
rare hostile that waits inside buried vaults and pays out its own loot tier. All three
documented in `src/features/README.md`; the two NPC-style systems depend on P1
structures for placement. A final pass added wanderer **haggling** (limited
negotiation attempts per restock cycle with a standing per-NPC discount), which
closes out the P5 follow-ups.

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
