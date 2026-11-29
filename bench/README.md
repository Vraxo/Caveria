# Benchmarks

Node-side microbenchmarks for the CPU-heavy world pipeline: terrain generation, lighting, and
chunk meshing. They run on synthetic but deterministic chunks (fixed seed, 3×3 neighborhood), so two
runs on the same machine are directly comparable.

They intentionally measure **CPU work only**. There is no renderer, GPU upload, DOM, or browser
frame-time capture here — see [Scope limits](#scope-limits).

## Running

```bash
npm run bench                          # human-readable table
npm run bench:json                     # also writes bench-results/bench.json
npx vitest bench                       # watch mode, re-runs on file change
npx vitest bench bench/meshing.bench.ts # a single suite
```

Vitest's benchmark mode is built on tinybench and prints `hz`, `mean`, `p99`, and `rme` (relative
margin of error) per benchmark. `npm run check` typechecks `bench/` along with `tests/`, so a
benchmark that stops compiling fails CI.

To compare a change against a saved baseline artifact:

```bash
npx vitest bench --run --compare bench-results/bench.json
```

`bench-results/` is git-ignored; CI uploads the JSON as a build artifact for the same purpose.

## What is measured

| Suite | Benchmark | Exercises |
| --- | --- | --- |
| `worldgen.bench.ts` | `TerrainGen.populateChunk` | Full 16×128×16 chunk: height/biome noise, caves, ores, shores, decoration |
| `worldgen.bench.ts` | `getSurfaceHeight` / `getSurfaceBiomeDefinition` | 256-column noise sampling (the per-column work inside `populateChunk`) |
| `lighting.bench.ts` | `initializeChunkLighting` — lit neighbours | Typical chunk load: an unlit chunk beside already-lit neighbours |
| `lighting.bench.ts` | `initializeChunkLighting` — unlit neighbours | Worst case: every neighbour starts dark, so propagation has far more seeds |
| `lighting.bench.ts` | `updateLightingAtEdit` (stone broken, torch placed) | Incremental light-increase path triggered by player edits |
| `lighting.bench.ts` | `updateLightingAtEdit` (opaque block placed, centre and chunk corner) | Bounded radius-15 rebuild used when an edit occludes light |
| `meshing.bench.ts` | `buildChunkMeshData` (3×3 fast path, fallback getter path) | Opaque + water buffer generation, including AO/light sampling |

Each suite builds its fixtures in `beforeAll`-style module scope (`fixtures.ts`), so fixture
construction is not part of any measurement. Edit benchmarks restore the fixture from a snapshot at
the start of every iteration; that restore (~9 chunks × 64 KB) is included in the measured time but
is an order of magnitude smaller than the edit itself. The meshing suites use a stub UV atlas and do
**not** call `createBufferGeometry`, so three.js object creation and GPU upload are excluded.

## Reference numbers

Indicative only — measured on the CI-class Linux container used for development, Node 22. Absolute
values vary by CPU; treat these as ratios and a sanity check, not a target.

| Benchmark | mean |
| --- | --- |
| `populateChunk` | ~5.8 ms |
| `initializeChunkLighting` — lit neighbours | ~1.7 ms |
| `initializeChunkLighting` — unlit neighbours | ~9.3 ms |
| `updateLightingAtEdit` — stone broken (light increase) | ~0.024 ms |
| `updateLightingAtEdit` — torch placed (light increase) | ~1.0 ms |
| `updateLightingAtEdit` — opaque block placed (centre / corner) | ~3.5 ms / ~3.4 ms |
| `buildChunkMeshData` — fast path / fallback | ~4.9 ms / ~5.1 ms |

## Findings

The suite paid for itself on its first run. All three regressions it exposed have been addressed:

- **Lighting rebuild (block placement): 11.0 ms → 3.5 ms (~3.1×).** Two brute-force passes dominated:
  961 full-height column casts and a seed scan that called the `getChunk` callback and allocated a
  4-element direction array per voxel. Fixed by resolving the 3×3 chunk neighbourhood once, unrolling
  the neighbour probes, direct packed-light access, starting each column cast below the empty sky
  (per-column top heights on `Chunk`), and flat direction tables in the propagation queues. Light
  output and dirty-chunk sets are byte-identical to the previous implementation across interior,
  border, surface, cave, and deep-rock edits.
- **Meshing: 10.7 ms → 4.9 ms (~2.2×).** Buried solid voxels are now rejected with six flat array
  reads before any per-face work; AO and light taps index the chunk arrays directly whenever the
  whole 3×3×3 neighbourhood is inside the chunk; tile UVs are cached per tile index instead of
  returning a fresh array per face; and the smooth-light curve is precomputed exactly for the
  (sum, count) pairs that can actually occur. Mesh buffers are byte-identical.
- **Light-increase asymmetry: documented, not a bug.** Placing a torch costs ~1.0 ms because block
  light must flood a ~14-block radius (≈11k voxels × 6 probes); breaking a block costs ~0.02 ms
  because no light level actually rises. The remaining cost is the flood itself, not overhead.

What is still open:

- **One mesh still overruns the frame slice.** 4.9 ms against `World.ts`'s 3.5 ms
  `STREAM_FRAME_BUDGET_MS` means a chunk-building frame can run ~1.4 ms long (~8.4 ms total,
  ≈115 FPS). `buildChunkMeshData` is already a pure typed-array stage documented as
  transfer-friendly, so moving it into a `ChunkWorker`-style pool is the structural fix; the
  synchronous path should stay as the fallback.
- **Worst-case lighting init (~9.3 ms)** applies only when a chunk is lit before its neighbours; the
  typical load is ~1.7 ms. `populateChunk` (~5.8 ms) runs in `ChunkWorker`, off the main thread.
