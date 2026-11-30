import { beforeEach, describe, expect, it } from 'vitest';
import { SAVE_VERSION, WorldPersistence } from '../../src/persistence/WorldPersistence';
import { ItemId } from '../../src/items/Item';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  public get length(): number { return this.values.size; }
  public clear(): void { this.values.clear(); }
  public getItem(key: string): string | null { return this.values.get(key) ?? null; }
  public key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  public removeItem(key: string): void { this.values.delete(key); }
  public setItem(key: string, value: string): void { this.values.set(key, value); }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
  });
});

function seedInventory(inventory: unknown): void {
  localStorage.setItem('caveria:world:v1:enchant-test', JSON.stringify({
    version: SAVE_VERSION,
    seed: 'enchant-test',
    inventory,
  }));
}

describe('enchantment persistence sanitization', () => {
  it('round-trips a valid enchant on a tool', () => {
    seedInventory([
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 'efficient' },
    ]);

    const save = new WorldPersistence('enchant-test').load();
    expect(save?.inventory[0]).toEqual({
      id: ItemId.StonePickaxe,
      count: 1,
      durability: 80,
      enchant: 'efficient',
    });
  });

  it('drops unknown enchant ids without failing the load', () => {
    seedInventory([
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 'mending' },
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 3 },
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: null },
    ]);

    const save = new WorldPersistence('enchant-test').load();
    for (const stack of save?.inventory ?? []) {
      expect(stack?.enchant).toBeUndefined();
    }
  });

  it('drops enchants placed on non-tool items', () => {
    seedInventory([
      { id: ItemId.OakPlanks, count: 4, enchant: 'sharpened' },
      { id: ItemId.GoldHelmet, count: 1, durability: 100, enchant: 'reinforced' },
    ]);

    const save = new WorldPersistence('enchant-test').load();
    for (const stack of save?.inventory ?? []) {
      expect(stack?.enchant).toBeUndefined();
    }
    // The stacks themselves survive; only the enchant is stripped.
    expect(save?.inventory[0]?.id).toBe(ItemId.OakPlanks);
    expect(save?.inventory[1]?.id).toBe(ItemId.GoldHelmet);
  });
});
