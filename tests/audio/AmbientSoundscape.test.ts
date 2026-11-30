import { describe, expect, it, vi } from 'vitest';
import { AmbientSoundscape } from '../../src/audio/AmbientSoundscape';
import type { SynthPrimitives } from '../../src/audio/SynthPrimitives';
import type { WebAudioEngine } from '../../src/audio/WebAudioEngine';

/** Minimal WebAudio mock: just enough graph for start()/update(). */
function createMockEngine(): WebAudioEngine {
  const param = (value = 0) => ({
    value,
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  return {
    worldAudioActive: true,
    context: {
      currentTime: 1,
      createBufferSource: vi.fn(() => ({
        buffer: null,
        loop: false,
        playbackRate: param(1),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        type: '',
        frequency: param(),
        Q: param(),
        connect: vi.fn(),
      })),
      createGain: vi.fn(() => ({ gain: param(), connect: vi.fn() })),
    },
    ambientGain: {},
    noiseBuffer: {},
  } as unknown as WebAudioEngine;
}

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

  it('keeps the rain bed quiet and thin, and adds fast discrete drops', () => {
    const engine = createMockEngine();
    const synth = {
      noiseBurst: vi.fn(),
      tone: vi.fn(),
      rand: vi.fn((min: number) => min),
    } as unknown as SynthPrimitives;
    const soundscape = new AmbientSoundscape(engine, synth);
    soundscape.setActive(true);

    soundscape.update(1, {
      underground: false,
      underwater: false,
      skyBrightness: 1,
      precipitation: 1,
      storm: false,
      exposedToSky: true,
    });

    // Bed gain target stays well under the old 0.16 (quiet, not unpleasant).
    const rainGainParam = (engine.context!.createGain as ReturnType<typeof vi.fn>).mock.results
      .map((result) => result.value.gain)
      .find((gain) => gain.setTargetAtTime.mock.calls.some(
        (call: unknown[]) => typeof call[0] === 'number' && (call[0] as number) > 0.05 && (call[0] as number) < 0.09
      ));
    expect(rainGainParam).toBeDefined();

    // Bed filter is a bandpass (thin), not the old fat highpass.
    const filters = (engine.context!.createBiquadFilter as ReturnType<typeof vi.fn>).mock.results
      .map((result) => result.value);
    expect(filters.some((filter) => filter.type === 'bandpass' && filter.frequency.value === 3200)).toBe(true);

    // A discrete drop fired: short, high, ambient-bus noise tick.
    expect(synth.noiseBurst).toHaveBeenCalledWith(expect.objectContaining({
      duration: 0.014,
      filterType: 'highpass',
      bus: 'ambient',
    }));
    const drop = (synth.noiseBurst as ReturnType<typeof vi.fn>).mock.calls.find(
      (call) => call[0].duration === 0.014
    )![0];
    expect(drop.freq).toBeGreaterThanOrEqual(3800);
    expect(drop.gain).toBeLessThan(0.03);
  });
});
