import { describe, expect, it } from 'vitest';
import { drainStacks } from '../../src/gameplay/DeathLoot';
import { ItemId } from '../../src/items/ItemTypes';

describe('death loot drain', () => {
  it('removes every non-empty stack and returns fresh copies', () => {
    const slots: Array<{ id: ItemId; count: number } | null> = [
      { id: ItemId.WoodenPickaxe, count: 1 },
      null,
      { id: ItemId.Cobblestone, count: 32 },
      { id: ItemId.CaveBerries, count: 0 },
      null,
    ];

    const taken = drainStacks(slots);

    expect(taken).toEqual([
      { id: ItemId.WoodenPickaxe, count: 1 },
      { id: ItemId.Cobblestone, count: 32 },
    ]);
    expect(slots).toEqual([null, null, null, { id: ItemId.CaveBerries, count: 0 }, null]);
    // The returned stacks are copies: mutating them must not touch `slots`.
    taken[0]!.count = 99;
    expect(slots[0]).toBeNull();
  });

  it('returns an empty list for an already-empty inventory', () => {
    const slots: Array<null> = [null, null, null];
    expect(drainStacks(slots)).toEqual([]);
    expect(slots).toEqual([null, null, null]);
  });
});
