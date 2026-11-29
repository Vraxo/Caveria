import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DayNightCycle } from '../../src/rendering/DayNightCycle';

function installCanvasMock(): void {
  const context = { fillStyle: '', fillRect: vi.fn() };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
  };
  vi.stubGlobal('document', { createElement: () => canvas });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('optional day and night cycle', () => {
  it('holds fixed daytime and ignores time controls when disabled', () => {
    installCanvasMock();
    const cycle = new DayNightCycle(new THREE.Scene(), false);

    expect(cycle.enabled).toBe(false);
    expect(cycle.timeOfDay).toBe(0.25);
    expect(cycle.isNight).toBe(false);
    expect(cycle.getFormattedClock()).toBe('12:00 (Fixed Day)');

    // The saved clock remains dormant even though lighting is fixed at noon.
    cycle.timeOfDay = 0.8;
    cycle.advanceTime(0.5);
    cycle.skipToMorning();
    cycle.update(180, new THREE.Vector3(4, 10, -2));

    expect(cycle.timeOfDay).toBe(0.8);
    expect(cycle.isNight).toBe(false);
    expect(cycle.skyColor.getHex()).toBe(0x7ec4f8);
    expect(cycle.skyBrightness).toBeGreaterThan(0.9);
  });
});
