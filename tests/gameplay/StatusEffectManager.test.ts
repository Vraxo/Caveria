import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatusEffectManager } from '../../src/gameplay/StatusEffectManager';
import type { AudioManager } from '../../src/audio/AudioManager';
import type { Player } from '../../src/player/Player';
import type { PlayerVitals } from '../../src/player/PlayerVitals';
import type { World } from '../../src/world/World';

function makeElement() {
  return {
    textContent: '',
    className: '',
    replaceChildren: vi.fn(),
    append: vi.fn(),
    classList: {
      add: vi.fn(),
      remove: vi.fn(),
      toggle: vi.fn(),
    },
  };
}

function installDocumentMock(): void {
  const elements = new Map<string, ReturnType<typeof makeElement>>();
  vi.stubGlobal('document', {
    getElementById: (id: string) => {
      let element = elements.get(id);
      if (!element) {
        element = makeElement();
        elements.set(id, element);
      }
      return element;
    },
    createElement: () => makeElement(),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StatusEffectManager hydration feature', () => {
  it('ignores saved and newly applied hydration when water survival is disabled', () => {
    installDocumentMock();
    const vitals = {
      setExhaustionMultiplier: vi.fn(),
      setUnderwaterAirDrainMultiplier: vi.fn(),
    } as unknown as PlayerVitals;
    const manager = new StatusEffectManager(
      {} as World,
      {} as Player,
      vitals,
      null,
      { playDrink: vi.fn() } as unknown as AudioManager,
      [
        { id: 'hydrated', remaining: 120 },
        { id: 'water-breathing', remaining: 60 },
      ],
      false
    );

    manager.addEffect('hydrated', 90);
    manager.update(0.1, true);

    expect(manager.has('hydrated')).toBe(false);
    expect(manager.has('water-breathing')).toBe(true);
    expect(manager.snapshots()).toEqual([{ id: 'water-breathing', remaining: 59.9 }]);
    expect(vitals.setExhaustionMultiplier).toHaveBeenCalledWith(1);
    expect(vitals.setUnderwaterAirDrainMultiplier).toHaveBeenCalledWith(0.2);
  });

  it('keeps hydration enabled by default for existing callers and saves', () => {
    installDocumentMock();
    const manager = new StatusEffectManager(
      {} as World,
      {} as Player,
      {} as PlayerVitals,
      null,
      {} as AudioManager,
      [{ id: 'hydrated', remaining: 30 }]
    );

    expect(manager.has('hydrated')).toBe(true);
  });
});
