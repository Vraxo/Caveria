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
| `updateLightingAtEdit` — torch placed (light increase) | ~1.1 ms |
| `updateLightingAtEdit` — opaque block placed (centre / corner) | ~3.8 ms / ~3.3 ms |
| `buildChunkMeshData` — fast path / fallback | ~10.7 ms / ~10.3 ms |

## Findings

The suite paid for itself on its first run:

- **Fixed:** placing an opaque block cost ~11 ms of main-thread time, almost entirely in
  `updateLightingAtEdit`'s radius-15 rebuild. Two passes dominated it: 961 full-height column casts
  (961 × 128 voxels) and a seed scan that called the `getChunk` callback and allocated a 4-element
  direction array per voxel. Resolving the 3×3 chunk neighbourhood once, unrolling the four neighbour
  probes, and dropping redundant bounds-checked accessors brought it to ~3.8 ms (**~2.9×**) with
  byte-identical light output and dirty-chunk sets across interior, border, surface, cave, and
  deep-rock edits.
- **Open:** meshing is ~10 ms per chunk against `World.ts`'s 3.5 ms streaming budget, so a chunk
  cannot finish inside its frame slice. The "3×3 fast path" is within noise of the fallback getter
  path here, so the chunk-lookup optimisation is not where the time goes.
- **Open:** the worst-case lighting init (~9.3 ms) only applies when a chunk is lit before its
  neighbours; the typical case is ~1.7 ms. `populateChunk` (~5.8 ms) runs in `ChunkWorker`, not on
  the main thread.

## Methodology notes

- Fixtures use `BENCH_SEED` from `fixtures.ts`; keep it fixed so results stay comparable over time.
- Each benchmark returns nothing; computed values are written to a `sink` object so V8 cannot
  discard the work. Do the same when adding benchmarks.
- Prefer `time`/`warmupTime` over a fixed iteration count so slow machines still finish.
- Never assert on timing in a benchmark — CI runners are shared and noisy. Regressions are reviewed
  from the artifact, not enforced by a threshold.

## Scope limits

`src/features/README.md` still forbids calling a disabled world feature "zero-cost" without
representative profiling, and these benchmarks do not close that gap on their own:

- They measure **CPU only** — no frame pacing, GPU upload, draw-call count, or heap growth.
- They do not run the render loop, so per-frame costs such as `World.update`, mob simulation, and
  particle/weather work are out of scope.
- Frame-time and memory claims still need a browser profile (DevTools Performance + Memory) of a
  representative world with the feature on and off.

Adding a hot path: create `bench/<area>.bench.ts`, import from `../src/...`, reuse helpers from
`fixtures.ts`, and add a row to the table above.
