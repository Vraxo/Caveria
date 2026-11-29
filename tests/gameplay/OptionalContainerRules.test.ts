import { describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { ChestManager, CHEST_SLOT_COUNT } from '../../src/gameplay/ChestManager';
import { FurnaceManager } from '../../src/gameplay/FurnaceManager';
import { ItemId } from '../../src/items/Item';
import type { AudioManager } from '../../src/audio/AudioManager';
import type { WeatherEnvironment } from '../../src/rendering/WeatherEnvironment';
import { createFakeWorld } from '../fixtures/FakeWorld';

describe('optional storage and smelting rules', () => {
  it('keeps chest contents dormant and prevents breaking from spilling them while disabled', () => {
    const slots = new Array(CHEST_SLOT_COUNT).fill(null);
    slots[4] = { id: ItemId.GoldIngot, count: 7 };
    const snapshot = { x: 2, y: 5, z: -1, slots };
    const dropItem = vi.fn();
    const manager = new ChestManager(
      createFakeWorld({ getBlock: () => BlockId.Chest }),
      [snapshot],
      dropItem,
      false
    );

    expect(manager.getOrCreate(snapshot.x, snapshot.y, snapshot.z)).toBeNull();
    manager.breakAt(snapshot.x, snapshot.y, snapshot.z);

    expect(manager.snapshots()).toEqual([snapshot]);
    expect(dropItem).not.toHaveBeenCalled();
  });

  it('freezes and preserves furnace state and contents while crafting and smelting are disabled', () => {
    const snapshot = {
      x: 3,
      y: 8,
      z: -2,
      input: { id: ItemId.GoldOre, count: 2 },
      fuel: { id: ItemId.Coal, count: 4 },
      output: { id: ItemId.GoldIngot, count: 1 },
      burnRemaining: 13,
      burnTotal: 80,
      smeltProgress: 5,
    };
    const dropItem = vi.fn();
    const manager = new FurnaceManager(
      createFakeWorld(),
      {} as AudioManager,
      {} as WeatherEnvironment,
      [snapshot],
      dropItem,
      false
    );

    manager.update(20);
    expect(manager.getOrCreate(snapshot.x, snapshot.y, snapshot.z)).toBeNull();
    expect(manager.getRecipe(snapshot, snapshot.input)).toBeNull();
    manager.breakAt(snapshot.x, snapshot.y, snapshot.z);

    expect(manager.snapshot()).toEqual([snapshot]);
    expect(dropItem).not.toHaveBeenCalled();
  });
});
