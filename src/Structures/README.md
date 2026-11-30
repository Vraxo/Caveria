# Structures

This feature owns the optional `structures` world mechanic: deterministic, theme-neutral
sites that give exploration a payoff without assuming any particular fantasy flavor.

- `StructurePlacer.ts` places two structure kinds on a fixed 256-block grid and answers
  which structure (if any) owns a given cache position.
- `StructureLoot.ts` defines the one-time cache tables and the deterministic rolls that
  `ChestManager` materializes on first open or break.

## Structure kinds

- **Surface ruins**: a flattened foundation with a broken, mossy wall ring and one or two
  loot caches. Sites are rejected on flooded ground or slopes steeper than the ruin can
  settle, so ruins read as intentional rather than terrain damage.
- **Buried vaults**: a sealed 7x7 room (floor, walls, ceiling) carved below the surface
  with one or two loot caches. Sites are rejected unless every footprint corner sits on
  dry ground above the roof.

Both kinds are deliberately understated: plain stone construction and supplies, no lore
or faction dressing. This follows the project-wide theme-neutral content rule in
`AGENTS.md`; richer or themed structure kinds can be added later as new layouts behind
the same placement contract.

## Placement contract

- Layouts are a pure function of `(seed, cell coordinates)` plus surface-height noise.
  Any chunk — synchronous, worker-generated, or generated in any order — stamps the same
  blocks for structures whose footprint overlaps it. `stampChunk` only writes inside the
  chunk it is given; it never depends on neighbor state.
- Generation order therefore cannot change the world, and worker/sync paths agree as long
  as both use the same seed (the same rule as biome selection).
- `TerrainGen` receives the placer by injection (`attachStructures`) using a type-only
  import, so worlds with the mechanic off never load this folder at runtime. Chunk workers
  dynamically `import()` the placer only when the request's `structuresEnabled` flag is
  set, and the main thread loads it in `Game.initializeOptionalFeatures` before the first
  chunk is generated.

## Cache loot and `ChestManager`

Worldgen only stamps the `Chest` block; contents materialize lazily on the main thread:

- First `getOrCreate` (open) or `breakAt` of an unopened cache rolls
  `StructureLootSource.rollStructureLoot`, a pure function of `(seed, position)`, and the
  stacks persist in the normal chest snapshots from then on.
- Breaking a structure cache keeps an empty snapshot behind as the "already looted"
  marker, so a chest replaced at the same position cannot re-roll the cache. The marker
  is inert saved state while the mechanic is off, exactly like other dormant snapshots.
- Cross-option behavior: opening caches requires `chest-storage` (they follow ordinary
  chest rules, including dormancy when storage is disabled). Cache loot is **not** gated
  by `loot-drops` — container contents are outside that option, matching fishing catches
  and saved storage. While `structures` itself is disabled, untouched caches never
  materialize contents; already-materialized snapshots keep working as ordinary chests.

## Costs while disabled

Runtime cost of the off path is limited to existing call sites that check for an absent
provider or placer (`ChestManager.setStructureLoot` stays `null`, `TerrainGen` holds
`null`), plus erased type-only imports. The feature's code, loot tables, and worker-side
placer live in lazily loaded chunks. Per `src/features/README.md`, these small residual
checks are documented rather than claimed to be zero-cost.

## Tests

- `tests/Structures/StructurePlacer.test.ts`: order independence, predicate agreement,
  flooded-site rejection, TerrainGen determinism with a real seed, and the no-placer gate.
- `tests/Structures/StructureLoot.test.ts`: table validation, deterministic rolls, and
  non-cache positions.
- `tests/gameplay/StructureChestLoot.test.ts`: materialization, the looted marker against
  re-rolls, player-chest behavior, the structures-off path, and storage-disabled dormancy.
- Profile migrations and the world-creation checkbox are covered by the existing
  `WorldFeatureProfile` and `WorldMechanicControls` suites (profile v15).
