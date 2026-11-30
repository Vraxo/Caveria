/**
 * Browser frame-time and heap capture for representative play.
 *
 * Informational only — like `npm run bench`, it has no CI pass/fail thresholds. Run it from a
 * real browser with `?perfCapture=manual` or `?perfCapture=scripted`; see
 * `bench/browser/README.md` for workloads and how to read a report.
 */

export interface PerfPhaseReport {
  name: string;
  /** Active capture time: inter-frame deltas, excluding backgrounded gaps. */
  durationMs: number;
  frames: number;
  /** Frames skipped because the tab looked backgrounded (gap above `maxFrameGapMs`). */
  excludedGaps: number;
  avgFrameMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  /** Time the main thread spent in `update` + `render` for each frame. */
  avgWorkMs: number;
  p95WorkMs: number;
  longFrames: number;
  stalls: number;
  /** `performance.memory` samples (Chromium only); `null` where unavailable. */
  heapUsedMB: { first: number; peak: number } | null;
}

export interface PerfReportContext {
  userAgent: string;
  devicePixelRatio: number;
  viewport: { width: number; height: number };
  renderDistance: number;
  meshingOffThread: boolean;
  chunkWorkersActive: boolean;
}

export interface PerfReport {
  capturedAt: string;
  mode: 'manual' | 'scripted';
  context: PerfReportContext;
  longFrameMs: number;
  stallMs: number;
  phases: PerfPhaseReport[];
}

/** Console/devtools bridge installed on `window` only when `?perfCapture` is active. */
export interface CaveriaPerfBridge {
  report: PerfReport | null;
  /** Resolves when the capture finishes (F8 in manual mode, end of phases when scripted). */
  whenDone: Promise<PerfReport>;
  /** Starts a named phase from the console during a manual run. */
  markPhase: (name: string) => void;
}

declare global {
  interface Window {
    __caveriaPerf?: CaveriaPerfBridge;
  }
}

export interface FrameCaptureOptions {
  mode: 'manual' | 'scripted';
  /** Frame time above which a frame counts as long. Default 50 ms. */
  longFrameMs?: number;
  /** Frame time above which a frame counts as a stall. Default 100 ms. */
  stallMs?: number;
  /** Record gaps larger than this as backgrounded instead of as frames. Default 5000 ms. */
  maxFrameGapMs?: number;
  /** Heap probe in bytes; return `null` where unavailable. Sampled about once per second. */
  heapSampler?: () => number | null;
  heapIntervalMs?: number;
}

interface PhaseAccumulator {
  name: string;
  activeMs: number;
  frameMs: number[];
  workMs: number[];
  longFrames: number;
  stalls: number;
  excludedGaps: number;
  heapFirstMB: number | null;
  heapPeakMB: number | null;
  lastHeapAtMs: number;
  lastRecordAtMs: number | null;
}

/** Chromium-only heap probe; other browsers report `null` and the report omits heap fields. */
export function defaultHeapSampler(): number | null {
  const withMemory = performance as Performance & {
    memory?: { usedJSHeapSize: number };
  };
  return withMemory.memory?.usedJSHeapSize ?? null;
}

function bytesToMB(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

/** Nearest-rank percentile over an unsorted sample list. */
function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil(p * sorted.length)));
  return sorted[rank - 1];
}

function average(samples: readonly number[]): number {
  if (samples.length === 0) return 0;
  let total = 0;
  for (const sample of samples) total += sample;
  return total / samples.length;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export class FrameCapture {
  private readonly longFrameMs: number;
  private readonly stallMs: number;
  private readonly maxFrameGapMs: number;
  private readonly heapSampler: (() => number | null) | null;
  private readonly heapIntervalMs: number;
  private readonly phases: PhaseAccumulator[] = [];
  private current: PhaseAccumulator | null = null;
  private finished = false;

  constructor(private readonly options: FrameCaptureOptions) {
    this.longFrameMs = options.longFrameMs ?? 50;
    this.stallMs = options.stallMs ?? 100;
    this.maxFrameGapMs = options.maxFrameGapMs ?? 5000;
    this.heapSampler = options.heapSampler ?? null;
    this.heapIntervalMs = options.heapIntervalMs ?? 1000;
  }

  public get isFinished(): boolean {
    return this.finished;
  }

  /** Starts a new phase, closing the previous one. Frames before any phase land in `capture`. */
  public startPhase(name: string): void {
    if (this.finished) return;
    if (!this.current) {
      this.current = this.createPhase(name);
      this.phases.push(this.current);
      return;
    }
    if (this.current.name === name) return;
    this.current = this.createPhase(name);
    this.phases.push(this.current);
  }

  /**
   * Records one frame. `frameMs` is the rAF-to-rAF interval (pacing); `workMs` is main-thread
   * update+render time. Gaps above `maxFrameGapMs` count as excluded, not as stalls.
   */
  public record(frameMs: number, workMs: number, nowMs: number): void {
    if (this.finished) return;
    if (!this.current) this.startPhase('capture');
    const phase = this.current as PhaseAccumulator;

    if (phase.lastRecordAtMs !== null && nowMs - phase.lastRecordAtMs > this.maxFrameGapMs) {
      phase.excludedGaps++;
      phase.lastRecordAtMs = nowMs;
      phase.lastHeapAtMs = nowMs;
      return;
    }

    if (phase.lastRecordAtMs !== null) phase.activeMs += nowMs - phase.lastRecordAtMs;
    phase.lastRecordAtMs = nowMs;

    phase.frameMs.push(frameMs);
    phase.workMs.push(workMs);
    if (frameMs > this.longFrameMs) phase.longFrames++;
    if (frameMs > this.stallMs) phase.stalls++;

    if (this.heapSampler && nowMs - phase.lastHeapAtMs >= this.heapIntervalMs) {
      phase.lastHeapAtMs = nowMs;
      const bytes = this.heapSampler();
      if (bytes !== null) {
        const mb = bytesToMB(bytes);
        if (phase.heapFirstMB === null) phase.heapFirstMB = mb;
        phase.heapPeakMB = Math.max(phase.heapPeakMB ?? mb, mb);
      }
    }
  }

  /** Freezes the capture and returns the report for the caller's context snapshot. */
  public finish(context: PerfReportContext): PerfReport {
    this.finished = true;
    return {
      capturedAt: new Date().toISOString(),
      mode: this.options.mode,
      context,
      longFrameMs: this.longFrameMs,
      stallMs: this.stallMs,
      phases: this.phases.map(toPhaseReport),
    };
  }

  private createPhase(name: string): PhaseAccumulator {
    return {
      name,
      activeMs: 0,
      frameMs: [],
      workMs: [],
      longFrames: 0,
      stalls: 0,
      excludedGaps: 0,
      heapFirstMB: null,
      heapPeakMB: null,
      lastHeapAtMs: Number.NEGATIVE_INFINITY,
      lastRecordAtMs: null,
    };
  }
}

function toPhaseReport(phase: PhaseAccumulator): PerfPhaseReport {
  const frames = phase.frameMs.length;
  return {
    name: phase.name,
    durationMs: Math.round(phase.activeMs),
    frames,
    excludedGaps: phase.excludedGaps,
    avgFrameMs: round(average(phase.frameMs)),
    p50FrameMs: round(percentile(phase.frameMs, 0.5)),
    p95FrameMs: round(percentile(phase.frameMs, 0.95)),
    p99FrameMs: round(percentile(phase.frameMs, 0.99)),
    maxFrameMs: round(percentile(phase.frameMs, 1)),
    avgWorkMs: round(average(phase.workMs)),
    p95WorkMs: round(percentile(phase.workMs, 0.95)),
    longFrames: phase.longFrames,
    stalls: phase.stalls,
    heapUsedMB:
      phase.heapFirstMB !== null
        ? { first: phase.heapFirstMB, peak: phase.heapPeakMB ?? phase.heapFirstMB }
        : null,
  };
}
