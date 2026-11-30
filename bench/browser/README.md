# Browser performance capture

Frame-time and heap capture for a real browser session. It complements the Node-side
suite in [`bench/`](../README.md), which measures CPU work only: this harness records what
the player actually experiences — frame pacing, main-thread work, long frames, and
(Chromium) heap growth during representative play.

Like `npm run bench`, captures are **informational**: no CI thresholds, no pass/fail.
Absolute numbers are machine- and browser-specific; compare runs on the same machine,
browser, and settings.

## Running a capture

The harness is URL-gated and absent from normal sessions (it is dynamically imported only
when the flag is present — a development tool, not a world feature).

```bash
npm run dev          # or: npm run build && npm run preview
```

Then open the game with one of:

| URL | Behavior |
| --- | --- |
| `http://localhost:5173/?perfCapture=scripted` | Records automatically once you enter a world: four fixed phases (see below), then prints the report and resolves `window.__caveriaPerf.whenDone`. |
| `http://localhost:5173/?perfCapture=scripted:10` | Same, with 10 seconds per phase (allowed range 2–60; default 6). |
| `http://localhost:5173/?perfCapture=manual` | Records while you are in a world. Press **F8** to finish; the report is printed to the console and stored on `window.__caveriaPerf.report`. |

Heap sampling needs Chromium's `performance.memory`; other browsers report
`heapUsedMB: null` and everything else still works.

### Scripted phases

Enter a world from the title menu (the run starts on entry). Phases run in fixed order:

1. **`spawn-idle`** — stand still at spawn with chunk streaming active. Baseline load.
2. **`sprint`** — fly at 14 blocks/s due east, crossing chunk boundaries. Stresses
   generation, lighting, and meshing handoff. Movement is position-based, so the player
   may clip through terrain — expected for a capture; use a throwaway world if you care.
3. **`block-edits`** — toggle one surface block between air and its original state ten
   times a second (the lighting-flood and remesh paths a mining session hits). The block
   is restored exactly when the phase ends; the edit counter may still count the
   position. This is not a full mining interaction (no drops, particles, or input) —
   play manually for that and mark phases (below).
4. **`inventory-open`** — inventory screen open for the phase duration, then closed.

The scripted run ends by itself; the player ends up east of spawn. The report shows up in
the console as JSON.

### Manual runs and phase marks

With `?perfCapture=manual`, play normally. From the devtools console:

```js
window.__caveriaPerf.markPhase('mining');   // starts a new phase; previous one closes
window.__caveriaPerf.markPhase('caves');
// ... play ...
window.__caveriaPerf.whenDone.then(r => console.table(r.phases));
```

Press **F8** in-game to finish; the full report is printed and available as
`window.__caveriaPerf.report`.

## Reading a report

```jsonc
{
  "mode": "scripted",
  "longFrameMs": 50,        // frame time above which a frame counts as "long"
  "stallMs": 100,           // frame time above which a frame counts as a "stall"
  "context": { "renderDistance": 8, "meshingOffThread": true, "chunkWorkersActive": true, ... },
  "phases": [{
    "name": "sprint",
    "durationMs": 6000,     // active inter-frame time; backgrounded gaps excluded
    "frames": 372,
    "excludedGaps": 0,      // frames skipped because the tab looked backgrounded
    "avgFrameMs": 16.1, "p50FrameMs": 16.7, "p95FrameMs": 33.2,
    "p99FrameMs": 41.0, "maxFrameMs": 66.4,
    "avgWorkMs": 6.4, "p95WorkMs": 12.1,   // main-thread update + render
    "longFrames": 14, "stalls": 1,
    "heapUsedMB": { "first": 210.5, "peak": 244.0 }
  }]
}
```

- **`frameMs`** is rAF-to-rAF pacing (what "the game feels choppy" measures).
  **`workMs`** is how long the main thread spent in `update` + `render`. A phase with low
  `workMs` but high `p95FrameMs` points at the compositor/GPU or the browser; high both
  points at main-thread work.
- **Long frames / stalls** count `frameMs` above the thresholds (50/100 ms by default).
- **`excludedGaps`** > 0 means the tab was backgrounded mid-phase; prefer re-running
  with the tab focused.
- **Heap** is sampled about once per second: `first` vs `peak` shows growth during the
  phase. Compare peak across runs to check, for example, that a disabled feature no
  longer allocates during streaming.

### Comparing two runs

1. Run the same URL (same phase seconds, same world seed, same settings) before and
   after your change; keep both JSON reports.
2. Compare per-phase `p95FrameMs`, `longFrames`, `avgWorkMs`, and `heapUsedMB.peak`.
3. Record the machine, browser version, and `context` alongside any claim — the
   `context` block exists so a report is self-describing.

## Scope limits

- It does not measure GPU time directly (no WebGL disjoint timer queries yet); `workMs`
  is CPU-side main-thread time.
- The scripted sprint and edit phases approximate streaming and editing workloads; they
  are not a substitute for playing the game when judging feel.
- Node-side `npm run bench` remains the source of truth for CPU micro-costs (worldgen,
  lighting, meshing). Use captures for pacing, heap, and integration claims.
