import { describe, expect, it, vi } from 'vitest';
import { UiSoundEffects } from '../../src/audio/UiSoundEffects';
import type { SynthPrimitives } from '../../src/audio/SynthPrimitives';

describe('UI sound effects', () => {
  it('makes button clicks crisp and clicky while keeping a low thump body', () => {
    const synth = {
      noiseBurst: vi.fn(),
      tone: vi.fn(),
    } as unknown as SynthPrimitives;

    new UiSoundEffects(synth).playUiClick();

    // High, narrow noise transient = the click edge.
    expect(synth.noiseBurst).toHaveBeenCalledWith(expect.objectContaining({
      duration: 0.016,
      filterType: 'bandpass',
      freq: 2600,
      q: 1.3,
    }));
    // Tonal chirp falls fast so it reads as tactile, not a beep.
    expect(synth.tone).toHaveBeenCalledWith(expect.objectContaining({
      type: 'triangle',
      freq: 1150,
      freqEnd: 620,
      duration: 0.04,
    }));
    // Low body retained (shorter and quieter than the old thock).
    expect(synth.tone).toHaveBeenCalledWith(expect.objectContaining({
      type: 'triangle',
      freq: 200,
      freqEnd: 110,
      duration: 0.05,
      gain: 0.03,
    }));
    expect(synth.noiseBurst).toHaveBeenCalledTimes(1);
    expect(synth.tone).toHaveBeenCalledTimes(2);
  });
});
