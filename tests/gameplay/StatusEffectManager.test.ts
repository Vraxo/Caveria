import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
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

function installDocumentMock(): Map<string, ReturnType<typeof makeElement>> {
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
  return elements;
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

  it('treats hunger as full for well-fed recovery when hunger mechanics are disabled', () => {
    installDocumentMock();
    const vitals = {
      hunger: 0,
      hungerMechanicsEnabled: false,
      setExhaustionMultiplier: vi.fn(),
      setUnderwaterAirDrainMultiplier: vi.fn(),
      heal: vi.fn(() => true),
      addExhaustion: vi.fn(),
    } as unknown as PlayerVitals;
    const manager = new StatusEffectManager(
      { getBlock: () => BlockId.Air } as unknown as World,
      { position: { x: 0, y: 0, z: 0 } } as unknown as Player,
      vitals,
      null,
      {} as AudioManager,
      [{ id: 'well-fed', remaining: 10 }]
    );

    manager.update(5, false);

    expect(vitals.heal).toHaveBeenCalledWith(1);
    expect(vitals.addExhaustion).toHaveBeenCalledWith(0.65);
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

  it('freezes and preserves saved timed effects while still applying contact damage', () => {
    installDocumentMock();
    const snapshots = [
      { id: 'poisoned' as const, remaining: 12 },
      { id: 'water-breathing' as const, remaining: 30 },
      { id: 'regeneration' as const, remaining: 7 },
    ];
    const vitals = {
      setExhaustionMultiplier: vi.fn(),
      setUnderwaterAirDrainMultiplier: vi.fn(),
      damageNonLethal: vi.fn(),
      damage: vi.fn(),
      heal: vi.fn(),
      addExhaustion: vi.fn(),
    } as unknown as PlayerVitals;
    const temperature = { setStatusModifiers: vi.fn() };
    const manager = new StatusEffectManager(
      { getBlock: () => BlockId.Cactus } as unknown as World,
      { position: { x: 0, y: 0, z: 0 } } as unknown as Player,
      vitals,
      temperature as never,
      { playDrink: vi.fn() } as unknown as AudioManager,
      snapshots,
      true,
      false
    );

    expect(manager.enabled).toBe(false);
    expect(manager.has('poisoned')).toBe(false);
    expect(manager.addEffect('nausea', 20)).toBe(false);
    expect(manager.poison(15)).toBe(false);
    manager.update(5, false);

    expect(manager.snapshots()).toEqual(snapshots);
    expect(vitals.damageNonLethal).not.toHaveBeenCalled();
    expect(vitals.heal).not.toHaveBeenCalled();
    expect(vitals.setExhaustionMultiplier).toHaveBeenCalledWith(1);
    expect(vitals.setUnderwaterAirDrainMultiplier).toHaveBeenCalledWith(1);
    expect(temperature.setStatusModifiers).toHaveBeenCalledWith(0, 0, false);
    expect(vitals.damage).toHaveBeenCalledWith(1, 'environment');

    expect(manager.removeEffect('poisoned')).toBe(true);
    expect(manager.snapshots()).toEqual(snapshots.slice(1));
  });

  it('does not rebuild the hidden status HUD during disabled updates', () => {
    const elements = installDocumentMock();
    const vitals = {
      setExhaustionMultiplier: vi.fn(),
      setUnderwaterAirDrainMultiplier: vi.fn(),
    } as unknown as PlayerVitals;
    const manager = new StatusEffectManager(
      {} as World,
      {} as Player,
      vitals,
      null,
      {} as AudioManager,
      [],
      true,
      false
    );
    const hud = elements.get('status-effects')!;

    manager.update(0.016, true);
    manager.update(0.016, true);

    expect(hud.replaceChildren).toHaveBeenCalledOnce();
    expect(hud.classList.toggle).toHaveBeenCalledOnce();
  });
});
