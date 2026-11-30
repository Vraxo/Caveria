import { describe, expect, it } from 'vitest';
import { SCRIPTED_PHASES, ScriptedCapture } from '../../src/perf/ScriptedCapture';

function createRun(phaseSeconds: number) {
  const events: string[] = [];
  const run = new ScriptedCapture(phaseSeconds, {
    onPhaseStart: (phase) => events.push(`start:${phase}`),
    onPhaseTick: (phase, dt) => events.push(`tick:${phase}:${dt}`),
    onPhaseEnd: (phase) => events.push(`end:${phase}`),
    onComplete: () => events.push('complete'),
  });
  return { run, events };
}

describe('ScriptedCapture', () => {
  it('runs every phase in order for the configured duration, then completes', () => {
    const { run, events } = createRun(0.5);

    // 0.5 s phase at 0.1 s per tick: 5 ticks end each phase.
    for (let i = 0; i < 25 && !run.isDone; i++) run.tick(0.1);

    expect(run.isDone).toBe(true);
    expect(events.filter((event) => event.startsWith('start:'))).toEqual(
      SCRIPTED_PHASES.map((phase) => `start:${phase}`)
    );
    expect(events.filter((event) => event.startsWith('end:'))).toEqual(
      SCRIPTED_PHASES.map((phase) => `end:${phase}`)
    );
    expect(events.at(-1)).toBe('complete');
  });

  it('ticks the active phase every frame while it runs', () => {
    const { run, events } = createRun(1);
    run.tick(0.5);
    run.tick(0.5);
    run.tick(0.5); // crosses the 1 s boundary: sprint starts on this tick

    expect(events.filter((event) => event === 'tick:spawn-idle:0.5')).toHaveLength(2);
    expect(events).toContain('end:spawn-idle');
    expect(events).toContain('start:sprint');
    expect(events.at(-1)).toBe('tick:sprint:0.5');
    expect(run.currentPhase).toBe('sprint');
  });

  it('ignores ticks after completion', () => {
    const { run, events } = createRun(2);
    for (let i = 0; i < 4; i++) run.tick(2);
    expect(run.isDone).toBe(true);
    const count = events.length;
    run.tick(1);
    expect(events).toHaveLength(count);
    expect(run.currentPhase).toBeNull();
  });

  it('exposes the current phase name for diagnostics', () => {
    const { run } = createRun(6);
    expect(run.currentPhase).toBeNull();
    run.tick(0.016);
    expect(run.currentPhase).toBe('spawn-idle');
  });
});
