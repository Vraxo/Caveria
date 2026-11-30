import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../src/player/Player';
import type { VoxelHit } from '../../src/player/Raycaster';
import { BlockId } from '../../src/content/BlockId';
import type { FishingManager } from '../../src/gameplay/FishingManager';
import type { WaterSurvivalSystem } from '../../src/gameplay/WaterSurvivalSystem';
import { ItemId, createStack } from '../../src/items/Item';
import { createDefaultUseRegistry } from '../../src/gameplay/interactions/DefaultUseHandlers';
import type { UseInteractionContext } from '../../src/gameplay/interactions/UseInteractionRegistry';

describe('optional use handlers', () => {
  it('picks up a lazily initialized water system after the use registry is created', () => {
    let waterSurvival: WaterSurvivalSystem | null = null;
    const drinkSource = vi.fn();
    const registry = createDefaultUseRegistry({
      player: {} as Player,
      vitals: {} as never,
      audio: {} as never,
      getFishing: () => null,
      getWaterSurvival: () => waterSurvival,
      consumables: {} as never,
      blockUse: {} as never,
      onUseFarm: () => 'none',
      onSetWaypoint: () => false,
    });
    const context: UseInteractionContext = {
      creativeMode: false,
      allowWorldUse: true,
      sneaking: true,
      held: null,
      hit: null,
      waterHit: { blockX: 3, blockY: 12, blockZ: -4 } as VoxelHit,
      foodCooldown: 0,
    };

    expect(registry.resolve(context)).toBeNull();
    expect(drinkSource).not.toHaveBeenCalled();

    waterSurvival = { drinkSource } as unknown as WaterSurvivalSystem;
    expect(registry.resolve(context)).toEqual({ animation: 'place' });
    expect(drinkSource).toHaveBeenCalledWith(3, 12, -4);
  });

  it('does not use a fishing rod until the optional fishing system is available', () => {
    const eye = { x: 1, y: 2, z: 3 };
    const direction = { x: 0, y: 0, z: 1 };
    const player = {
      getEyePosition: vi.fn(() => eye),
      getForwardDirection: vi.fn(() => direction),
    } as unknown as Player;
    const useFishingRod = vi.fn(() => ({ handled: true, rodWear: false }));
    let fishing: FishingManager | null = null;
    const registry = createDefaultUseRegistry({
      player,
      vitals: {} as never,
      audio: {} as never,
      getFishing: () => fishing,
      getWaterSurvival: () => null,
      consumables: { consumeDirect: vi.fn(() => null) } as never,
      blockUse: {} as never,
      onUseFarm: () => 'none',
      onSetWaypoint: () => false,
    });
    const context: UseInteractionContext = {
      creativeMode: false,
      allowWorldUse: true,
      sneaking: false,
      held: createStack(ItemId.FishingRod),
      hit: null,
      waterHit: null,
      foodCooldown: 0,
    };

    expect(registry.resolve(context)).toBeNull();
    expect(useFishingRod).not.toHaveBeenCalled();

    fishing = { use: useFishingRod } as unknown as FishingManager;
    expect(registry.resolve(context)).toMatchObject({ animation: 'place' });
    expect(useFishingRod).toHaveBeenCalledWith(eye, direction);
  });

  it('leaves farm blocks untouched when the farming callback is disabled', () => {
    const useFarm = vi.fn(() => 'none' as const);
    const registry = createDefaultUseRegistry({
      player: {} as Player,
      vitals: {} as never,
      audio: {} as never,
      getFishing: () => null,
      getWaterSurvival: () => null,
      consumables: { consumeDirect: vi.fn(() => null) } as never,
      blockUse: { execute: vi.fn(() => false) } as never,
      onUseFarm: useFarm,
      onSetWaypoint: () => false,
    });
    const context: UseInteractionContext = {
      creativeMode: false,
      allowWorldUse: true,
      sneaking: false,
      held: createStack(ItemId.WoodenHoe),
      hit: { blockId: BlockId.FarmlandDry, blockX: 4, blockY: 8, blockZ: 2 } as VoxelHit,
      waterHit: null,
      foodCooldown: 0,
    };

    expect(registry.resolve(context)).toBeNull();
    expect(useFarm).toHaveBeenCalledWith(4, 8, 2, ItemId.WoodenHoe);
  });
});
