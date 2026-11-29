import { describe, expect, it, vi } from 'vitest';
import { AmbientSoundscape } from '../../src/audio/AmbientSoundscape';
import type { SynthPrimitives } from '../../src/audio/SynthPrimitives';
import type { WebAudioEngine } from '../../src/audio/WebAudioEngine';

describe('optional world ambience audio', () => {
  it('keeps environmental one-shots and updates silent when ambience is disabled', () => {
    const engine = {
      worldAudioActive: true,
      context: null,
      ambientGain: null,
      noiseBuffer: null,
    } as unknown as WebAudioEngine;
    const synth = {
      noiseBurst: vi.fn(),
      tone: vi.fn(),
      rand: vi.fn(() => 1),
    } as unknown as SynthPrimitives;
    const soundscape = new AmbientSoundscape(engine, synth);

    soundscape.setEnabled(false);
    soundscape.setActive(true);
    soundscape.update(10, {
      underground: false,
      underwater: false,
      skyBrightness: 1,
      precipitation: 1,
      storm: true,
    });
    soundscape.playThunder(1);

    expect(synth.noiseBurst).not.toHaveBeenCalled();
    expect(synth.tone).not.toHaveBeenCalled();
  });
});
