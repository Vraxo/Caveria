import { describe, expect, it, vi } from 'vitest';
import { Game } from '../../src/core/Game';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  setMechanicEnabled,
} from '../../src/features/WorldFeatureProfile';

function invokePrivate(methodName: string, receiver: object, ...args: unknown[]): unknown {
  const method = Object.getOwnPropertyDescriptor(Game.prototype, methodName)?.value as
    ((this: object, ...methodArgs: unknown[]) => unknown) | undefined;
  if (!method) throw new Error(`Missing Game method: ${methodName}`);
  return method.call(receiver, ...args);
}

describe('Game optional world rules', () => {
  it('keeps furnace snapshots but skips furnace processing and UI updates while crafting is disabled', () => {
    const savedFurnaces = [{
      x: 3, y: 8, z: -2,
      input: { id: 1, count: 2 },
      fuel: { id: 2, count: 4 },
      output: null,
      burnRemaining: 13,
      burnTotal: 80,
      smeltProgress: 5,
    }];
    const furnaces = { update: vi.fn(), snapshot: vi.fn(() => savedFurnaces) };
    const furnaceModal = { update: vi.fn() };
    const participants: Array<{
      id: string;
      updates?: Record<string, (dt: number) => void>;
      snapshot?: () => unknown;
    }> = [];
    const features = {
      register(participant: typeof participants[number]) {
        participants.push(participant);
        return this;
      },
    };
    const profile = setMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'crafting', false);
    const game = Object.assign(Object.create(Game.prototype) as object, {
      features,
      featureProfile: profile,
      furnaces,
      furnaceModal,
    });

    invokePrivate('registerFeatureParticipants', game);

    const disabledState = participants.find(({ id }) => id === 'furnaces-disabled-state');
    expect(disabledState?.updates).toBeUndefined();
    expect(disabledState?.snapshot?.()).toEqual({ furnaces: savedFurnaces });
    expect(participants.some(({ id }) => id === 'furnaces')).toBe(false);
    expect(participants.some(({ id }) => id === 'furnace-ui')).toBe(false);
    expect(furnaces.snapshot).toHaveBeenCalledOnce();
  });

  it('skips ambient soundscape updates when world ambience is disabled', () => {
    const participants: Array<{
      id: string;
      updates?: Record<string, (dt: number) => void>;
      snapshot?: () => unknown;
    }> = [];
    const features = {
      register(participant: typeof participants[number]) {
        participants.push(participant);
        return this;
      },
    };
    const profile = setMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'world-ambience', false);
    const game = Object.assign(Object.create(Game.prototype) as object, {
      features,
      featureProfile: profile,
    });

    invokePrivate('registerFeatureParticipants', game);

    expect(participants.some(({ id }) => id === 'ambient-audio')).toBe(false);
    expect(participants.some(({ id }) => id === 'atmosphere')).toBe(true);
  });

  it('leaves the ordinary E-key inventory entry point available independently of crafting', () => {
    const clearTarget = vi.fn();
    const openInventory = vi.fn();
    const game = Object.assign(Object.create(Game.prototype) as object, {
      interactions: { clearTarget },
      overlay: { openInventory },
    });

    invokePrivate('openInventoryScreen', game, 2);

    expect(clearTarget).toHaveBeenCalledOnce();
    expect(openInventory).toHaveBeenCalledWith(2);
  });

  it('blocks the enchanting table screen while the enchanting mechanic is disabled', () => {
    const clearTarget = vi.fn();
    const open = vi.fn(() => true);
    const openGameplayModal = vi.fn();
    const game = Object.assign(Object.create(Game.prototype) as object, {
      enchantingEnabled: false,
      interactions: { clearTarget },
      enchantModal: { open, isOpen: false },
      audio: { playInventoryOpen: vi.fn() },
      overlay: { openGameplayModal },
    });

    invokePrivate('openEnchantingScreen', game, 1, 2, 3);

    expect(open).not.toHaveBeenCalled();
    expect(clearTarget).not.toHaveBeenCalled();
    expect(openGameplayModal).not.toHaveBeenCalled();
  });

  it('opens the enchanting table screen when the mechanic is enabled', () => {
    const clearTarget = vi.fn();
    const open = vi.fn(() => true);
    const playInventoryOpen = vi.fn();
    const openGameplayModal = vi.fn();
    const game = Object.assign(Object.create(Game.prototype) as object, {
      enchantingEnabled: true,
      interactions: { clearTarget },
      enchantModal: { open, isOpen: false },
      audio: { playInventoryOpen },
      overlay: { openGameplayModal },
    });

    invokePrivate('openEnchantingScreen', game, 4, 5, 6);

    expect(clearTarget).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
    expect(playInventoryOpen).toHaveBeenCalledOnce();
    expect(openGameplayModal).toHaveBeenCalledOnce();
  });

  it('does not permit Creative mode when world access is disabled', () => {
    const audio = { playModeToggle: vi.fn() };
    const overlay = { updateStatus: vi.fn() };
    const inventory = { getSlot: vi.fn(), setSlot: vi.fn() };
    const game = Object.assign(Object.create(Game.prototype) as object, {
      creativeModeAccessEnabled: false,
      creativeMode: false,
      audio,
      overlay,
      inventory,
    });

    invokePrivate('toggleCreativeMode', game);

    expect(game).toHaveProperty('creativeMode', false);
    expect(audio.playModeToggle).not.toHaveBeenCalled();
    expect(overlay.updateStatus).not.toHaveBeenCalled();
    expect(inventory.setSlot).not.toHaveBeenCalled();
  });
});
