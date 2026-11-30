import { describe, expect, it } from 'vitest';
import { FrameCapture, type PerfReportContext } from '../../src/perf/FrameCapture';

const CONTEXT: PerfReportContext = {
  userAgent: 'test-agent',
  devicePixelRatio: 1,
  viewport: { width: 1280, height: 720 },
  renderDistance: 8,
  meshingOffThread: true,
  chunkWorkersActive: true,
};

function createCapture(options: Partial<ConstructorParameters<typeof FrameCapture>[0]> = {}) {
  return new FrameCapture({ mode: 'manual', ...options });
}

describe('FrameCapture', () => {
  it('computes frame statistics for a phase', () => {
    const capture = createCapture();
    capture.startPhase('run');
    // 10 frames: 10..100 ms in 10 ms steps.
    for (let i = 0; i < 10; i++) {
      capture.record(10 * (i + 1), 4, 1000 + i * 16);
    }
    const report = capture.finish(CONTEXT);
    const phase = report.phases[0];

    expect(phase.name).toBe('run');
    expect(phase.frames).toBe(10);
    expect(phase.durationMs).toBe(10 * 16 - 16);
    expect(phase.avgFrameMs).toBe(55);
    expect(phase.p50FrameMs).toBe(50);
    expect(phase.p95FrameMs).toBe(100);
    expect(phase.p99FrameMs).toBe(100);
    expect(phase.maxFrameMs).toBe(100);
    expect(phase.avgWorkMs).toBe(4);
    // Long-frame threshold 50 ms is exclusive, stall threshold 100 ms is exclusive.
    expect(phase.longFrames).toBe(5);
    expect(phase.stalls).toBe(0);
    expect(phase.heapUsedMB).toBeNull();
  });

  it('counts stalls and honors custom thresholds', () => {
    const capture = createCapture({ longFrameMs: 30, stallMs: 60 });
    capture.startPhase('run');
    capture.record(20, 5, 0);
    capture.record(40, 5, 16);
    capture.record(80, 5, 32);
    const phase = capture.finish(CONTEXT).phases[0];
    expect(phase.longFrames).toBe(2);
    expect(phase.stalls).toBe(1);
  });

  it('separates phases and starts an implicit capture phase when unmarked', () => {
    const capture = createCapture();
    capture.record(16, 5, 0);
    capture.record(16, 5, 16);
    capture.startPhase('sprint');
    capture.record(33, 8, 1000);
    const report = capture.finish(CONTEXT);

    expect(report.phases.map((phase) => phase.name)).toEqual(['capture', 'sprint']);
    expect(report.phases[0].frames).toBe(2);
    expect(report.phases[1].frames).toBe(1);
    // Re-opening the same name does not split a phase.
    capture.startPhase('sprint');
    expect(capture.isFinished).toBe(true); // finished captures ignore later marks
  });

  it('excludes backgrounded gaps instead of counting them as stalls', () => {
    const capture = createCapture({ maxFrameGapMs: 5000 });
    capture.startPhase('run');
    capture.record(16, 5, 0);
    capture.record(16, 5, 16);
    // Tab was backgrounded for two minutes.
    capture.record(120_000, 5, 120_016);
    capture.record(16, 5, 120_032);
    const phase = capture.finish(CONTEXT).phases[0];

    expect(phase.frames).toBe(3);
    expect(phase.excludedGaps).toBe(1);
    expect(phase.maxFrameMs).toBe(16);
    // Active duration is the healthy inter-frame deltas only (16 + 16), so the two-minute
    // background gap does not inflate the phase's duration.
    expect(phase.durationMs).toBe(32);
  });

  it('samples the heap through the injected sampler about once per interval', () => {
    let heap = 100 * 1024 * 1024;
    const capture = createCapture({
      heapSampler: () => heap,
      heapIntervalMs: 1000,
    });
    capture.startPhase('run');
    capture.record(16, 5, 0); // first sample: 100 MB
    heap = 150 * 1024 * 1024;
    capture.record(16, 5, 500); // inside the interval: no sample
    heap = 180 * 1024 * 1024;
    capture.record(16, 5, 1000); // interval elapsed: peak 180 MB
    heap = 90 * 1024 * 1024;
    capture.record(16, 5, 1500); // inside the interval: no sample
    const phase = capture.finish(CONTEXT).phases[0];

    expect(phase.heapUsedMB).toEqual({ first: 100, peak: 180 });
  });

  it('reports null heap data when the sampler is unavailable', () => {
    const capture = createCapture({ heapSampler: () => null });
    capture.startPhase('run');
    capture.record(16, 5, 0);
    capture.record(16, 5, 1000);
    expect(capture.finish(CONTEXT).phases[0].heapUsedMB).toBeNull();
  });

  it('stops recording after finish and keeps the report serializable', () => {
    const capture = createCapture();
    capture.startPhase('run');
    capture.record(16, 5, 0);
    const report = capture.finish(CONTEXT);
    capture.record(999, 999, 10_000);
    const second = capture.finish(CONTEXT);

    expect(report.phases[0].frames).toBe(1);
    expect(second.phases[0].frames).toBe(1);
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
    expect(report.mode).toBe('manual');
  });

  it('handles phases that never recorded a frame', () => {
    const capture = createCapture();
    capture.startPhase('empty');
    capture.startPhase('run');
    capture.record(16, 5, 0);
    const report = capture.finish(CONTEXT);
    expect(report.phases[0]).toMatchObject({ name: 'empty', frames: 0, durationMs: 0 });
    expect(report.phases[1].frames).toBe(1);
  });
});
