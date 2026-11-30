/**
 * Deterministic phase driver for `?perfCapture=scripted` runs.
 *
 * Phases run in fixed order for a fixed duration each; the hooks perform the actual workload
 * (idle, sprint across chunk boundaries, a block-edit burst, an open inventory) and open/close
 * the matching `FrameCapture` phase. See `bench/browser/README.md`.
 */

export const SCRIPTED_PHASES = [
  'spawn-idle',
  'sprint',
  'block-edits',
  'inventory-open',
] as const;

export type ScriptedPhase = (typeof SCRIPTED_PHASES)[number];

export interface ScriptedCaptureHooks {
  onPhaseStart(phase: ScriptedPhase): void;
  /** Called once per frame while the phase is active, after it has started. */
  onPhaseTick(phase: ScriptedPhase, dt: number): void;
  onPhaseEnd(phase: ScriptedPhase): void;
  onComplete(): void;
}

export class ScriptedCapture {
  private index = -1;
  private phaseElapsed = 0;
  private done = false;

  constructor(
    private readonly phaseSeconds: number,
    private readonly hooks: ScriptedCaptureHooks
  ) {}

  public get isDone(): boolean {
    return this.done;
  }

  public get currentPhase(): ScriptedPhase | null {
    return this.index >= 0 && this.index < SCRIPTED_PHASES.length
      ? SCRIPTED_PHASES[this.index]
      : null;
  }

  /** Advances the run by one frame; call once per frame before recording it. */
  public tick(dt: number): void {
    if (this.done) return;
    if (this.index === -1) {
      this.index = 0;
      this.hooks.onPhaseStart(SCRIPTED_PHASES[0]);
    }

    const phase = SCRIPTED_PHASES[this.index];
    this.hooks.onPhaseTick(phase, dt);
    this.phaseElapsed += dt;

    if (this.phaseElapsed >= this.phaseSeconds) {
      this.hooks.onPhaseEnd(phase);
      this.index += 1;
      this.phaseElapsed = 0;
      if (this.index >= SCRIPTED_PHASES.length) {
        this.done = true;
        this.hooks.onComplete();
        return;
      }
      this.hooks.onPhaseStart(SCRIPTED_PHASES[this.index]);
    }
  }
}
