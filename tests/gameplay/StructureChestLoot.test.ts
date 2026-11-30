import { describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { ChestManager, CHEST_SLOT_COUNT, type StructureLootProvider } from '../../src/gameplay/ChestManager';
import { ItemId } from '../../src/items/Item';
import { createFakeWorld } from '../fixtures/FakeWorld';

const CACHE = { x: 2, y: 5, z: -1 };
const OTHER = { x: 9, y: 5, z: 3 };

function cacheLoot() {
  return [{ id: ItemId.GoldIngot, count: 5 }];
}

function createManager(
  provider: StructureLootProvider | null,
  options: { enabled?: boolean; getBlock?: (x: number, y: number, z: number) => BlockId } = {}
) {
  const dropItem = vi.fn();
  const manager = new ChestManager(
    createFakeWorld({ getBlock: options.getBlock ?? (() => BlockId.Chest) }),
    undefined,
    dropItem,
    options.enabled ?? true
  );
  manager.setStructureLoot(provider);
  return { manager, dropItem };
}

const cacheProvider: StructureLootProvider = {
  isStructureChest: (x, y, z) => x === CACHE.x && y === CACHE.y && z === CACHE.z,
  rollStructureLoot: () => cacheLoot(),
};

describe('structure cache loot', () => {
  it('materializes one-time contents the first time a cache is opened', () => {
    const { manager } = createManager(cacheProvider);

    const state = manager.getOrCreate(CACHE.x, CACHE.y, CACHE.z);
    expect(state?.slots[0]).toEqual({ id: ItemId.GoldIngot, count: 5 });
    expect(state?.slots.slice(1).every((slot) => slot === null)).toBe(true);

    // The rolled contents persist like any other chest snapshot.
    expect(manager.snapshots()).toEqual([
      { ...CACHE, slots: [cacheLoot()[0], ...new Array(CHEST_SLOT_COUNT - 1).fill(null)] },
    ]);
  });

  it('drops an unopened cache on break and keeps an empty marker against re-rolls', () => {
    const { manager, dropItem } = createManager(cacheProvider);

    manager.breakAt(CACHE.x, CACHE.y, CACHE.z);
    expect(dropItem).toHaveBeenCalledWith(
      CACHE.x + 0.5,
      CACHE.y + 0.55,
      CACHE.z + 0.5,
      { id: ItemId.GoldIngot, count: 5 }
    );

    // The empty snapshot is the "already looted" marker: replacing the chest cannot re-roll.
    const marker = manager.snapshots();
    expect(marker).toHaveLength(1);
    expect(marker[0]).toMatchObject({ x: CACHE.x, y: CACHE.y, z: CACHE.z });
    expect(marker[0].slots.every((slot) => slot === null)).toBe(true);

    dropItem.mockClear();
    const reopened = manager.getOrCreate(CACHE.x, CACHE.y, CACHE.z);
    expect(reopened?.slots.every((slot) => slot === null)).toBe(true);
    manager.breakAt(CACHE.x, CACHE.y, CACHE.z);
    expect(dropItem).not.toHaveBeenCalled();
  });

  it('leaves player-placed chests on their existing empty-then-delete path', () => {
    const { manager, dropItem } = createManager(cacheProvider);

    const state = manager.getOrCreate(OTHER.x, OTHER.y, OTHER.z);
    expect(state?.slots.every((slot) => slot === null)).toBe(true);

    state!.slots[0] = { id: ItemId.Coal, count: 3 };
    manager.breakAt(OTHER.x, OTHER.y, OTHER.z);
    expect(dropItem).toHaveBeenCalledWith(
      OTHER.x + 0.5,
      OTHER.y + 0.55,
      OTHER.z + 0.5,
      { id: ItemId.Coal, count: 3 }
    );
    expect(manager.snapshots()).toEqual([]);
  });

  it('treats cache positions as ordinary chests when structures are not loaded', () => {
    const { manager, dropItem } = createManager(null);

    const state = manager.getOrCreate(CACHE.x, CACHE.y, CACHE.z);
    expect(state?.slots.every((slot) => slot === null)).toBe(true);

    manager.breakAt(CACHE.x, CACHE.y, CACHE.z);
    expect(dropItem).not.toHaveBeenCalled();
    expect(manager.snapshots()).toEqual([]);
  });

  it('keeps cache contents dormant while chest storage is disabled', () => {
    const { manager, dropItem } = createManager(cacheProvider, { enabled: false });

    expect(manager.getOrCreate(CACHE.x, CACHE.y, CACHE.z)).toBeNull();
    manager.breakAt(CACHE.x, CACHE.y, CACHE.z);
    expect(dropItem).not.toHaveBeenCalled();
    expect(manager.snapshots()).toEqual([]);
  });
});
