import { beforeEach, describe, expect, it } from 'vitest';
import { SAVE_VERSION, WorldPersistence } from '../../src/persistence/WorldPersistence';
import { enchantLevelOf, ItemId } from '../../src/items/Item';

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

  it('defaults legacy stacks to level 1 and round-trips explicit levels', () => {
    seedInventory([
      // Legacy save: enchant without enchantLevel.
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 'sharpened' },
      { id: ItemId.StoneSword, count: 1, durability: 100, enchant: 'efficient', enchantLevel: 3 },
      // Invalid levels are clamped into range.
      { id: ItemId.WoodenAxe, count: 1, durability: 60, enchant: 'reinforced', enchantLevel: 99 },
      { id: ItemId.WoodenAxe, count: 1, durability: 60, enchant: 'reinforced', enchantLevel: 'x' },
    ]);

    const save = new WorldPersistence('enchant-test').load();
    const [legacy, boosted, clamped, invalid] = save?.inventory ?? [];

    expect(legacy).toEqual({
      id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 'sharpened',
    });
    expect(enchantLevelOf(legacy!)).toBe(1);

    expect(boosted?.enchantLevel).toBe(3);
    expect(enchantLevelOf(boosted!)).toBe(3);

    expect(clamped?.enchantLevel).toBe(3);
    // Non-numeric levels are omitted; readers fall back to level 1.
    expect(invalid?.enchantLevel).toBeUndefined();
    expect(enchantLevelOf(invalid!)).toBe(1);
  });

  it('drops a level when its enchantment is dropped', () => {
    seedInventory([
      { id: ItemId.StonePickaxe, count: 1, durability: 80, enchant: 'mending', enchantLevel: 2 },
      { id: ItemId.OakPlanks, count: 4, enchantLevel: 2 },
    ]);

    const save = new WorldPersistence('enchant-test').load();
    for (const stack of save?.inventory ?? []) {
      expect(stack?.enchant).toBeUndefined();
      expect(stack?.enchantLevel).toBeUndefined();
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
