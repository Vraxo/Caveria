import { describe, expect, it, vi } from 'vitest';
import { ItemId } from '../../src/items/Item';
import { createSurvivalConsumableRegistry } from '../../src/gameplay/ConsumableActionRegistry';
import type { StatusEffectManager } from '../../src/gameplay/StatusEffectManager';
import type { PlayerVitals } from '../../src/player/PlayerVitals';
import type { AudioManager } from '../../src/audio/AudioManager';

describe('survival consumables with water survival disabled', () => {
  it('leaves bottled-water items unused and preserves non-hydration tonic effects', () => {
    const effects = {
      enabled: true,
      addEffect: vi.fn(() => true),
      removeEffect: vi.fn(),
      notify: vi.fn(),
      poison: vi.fn(),
    } as unknown as StatusEffectManager;
    const vitals = {
      heal: vi.fn(),
      eat: vi.fn(),
    } as unknown as PlayerVitals;
    const audio = {
      playDrink: vi.fn(),
      playMedicineUse: vi.fn(),
    } as unknown as AudioManager;
    const consumables = createSurvivalConsumableRegistry(effects, vitals, audio, false);

    expect(consumables.consumeDirect(ItemId.CleanWaterBottle)).toBeNull();
    expect(consumables.consumeDirect(ItemId.DirtyWaterBottle)).toBeNull();
    expect(audio.playDrink).not.toHaveBeenCalled();

    expect(consumables.consumeDirect(ItemId.CrystalFishTonic)).not.toBeNull();
    expect(effects.addEffect).toHaveBeenCalledWith('water-breathing', 180);
    expect(effects.addEffect).not.toHaveBeenCalledWith('hydrated', expect.any(Number));
    expect(effects.notify).toHaveBeenCalledWith('Crystal Fish Tonic · Water Breathing');
    expect(vitals.heal).toHaveBeenCalledWith(4);
    expect(audio.playDrink).toHaveBeenCalledOnce();
  });

  it('keeps instant healing and saved-poison cures available while timed effects are off', () => {
    const effects = {
      enabled: false,
      addEffect: vi.fn(() => false),
      removeEffect: vi.fn((id: string) => id === 'poisoned'),
      notify: vi.fn(),
      poison: vi.fn(() => false),
    } as unknown as StatusEffectManager;
    const vitals = {
      heal: vi.fn(),
      eat: vi.fn(() => true),
    } as unknown as PlayerVitals;
    const audio = {
      playDrink: vi.fn(),
      playMedicineUse: vi.fn(),
    } as unknown as AudioManager;
    const consumables = createSurvivalConsumableRegistry(effects, vitals, audio);

    expect(consumables.consumeDirect(ItemId.CrystalTonic)).not.toBeNull();
    expect(vitals.heal).toHaveBeenCalledWith(6);
    expect(effects.addEffect).toHaveBeenCalledWith('regeneration', 10);
    expect(effects.notify).toHaveBeenCalledWith('Crystal Tonic · Health restored');

    expect(consumables.consumeDirect(ItemId.Antidote)).not.toBeNull();
    expect(effects.removeEffect).toHaveBeenCalledWith('poisoned');
    expect(effects.notify).toHaveBeenCalledWith('Antidote cured the saved poison effect.');
    expect(audio.playMedicineUse).toHaveBeenCalledTimes(2);
  });
});
