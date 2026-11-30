import { describe, expect, it, vi } from 'vitest';
import {
  applyEnchant,
  applyRepair,
  applyUpgrade,
  canEnchant,
  canRepair,
  canUpgrade,
  ENCHANT_IDS,
  enchantCost,
  isEnchantId,
  isEnchantableItem,
  nextTierItem,
  repairCost,
  sanitizeEnchant,
  upgradeCost,
} from '../../src/enchanting/EnchantingRules';
import { Inventory } from '../../src/items/Inventory';
import { getAttackDamage, getMiningStats, ItemId } from '../../src/items/Item';
import { BlockId } from '../../src/content/BlockId';

function freshTool(id: ItemId, durability?: number): { id: ItemId; count: number; durability?: number } {
  const stack: { id: ItemId; count: number; durability?: number } = { id, count: 1 };
  if (durability !== undefined) stack.durability = durability;
  return stack;
}

function inventoryWith(id: ItemId, durability: number, materials: Array<[ItemId, number]>): Inventory {
  const inventory = new Inventory();
  inventory.setSlot(0, freshTool(id, durability));
  let slot = 1;
  for (const [material, count] of materials) {
    inventory.setSlot(slot++, { id: material, count });
  }
  return inventory;
}

describe('enchanting rules', () => {
  it('exposes only known enchant ids and tool-only eligibility', () => {
    expect(isEnchantId('sharpened')).toBe(true);
    expect(isEnchantId('sharpen')).toBe(false);
    expect(isEnchantId(7)).toBe(false);
    expect(sanitizeEnchant('efficient', ItemId.WoodenPickaxe)).toBe('efficient');
    expect(sanitizeEnchant('efficient', ItemId.OakPlanks)).toBeNull();
    expect(sanitizeEnchant('mending', ItemId.WoodenPickaxe)).toBeNull();

    expect(isEnchantableItem(ItemId.StoneAxe)).toBe(true);
    expect(isEnchantableItem(ItemId.GoldHelmet)).toBe(false);
    expect(isEnchantableItem(ItemId.OakPlanks)).toBe(false);
    expect(ENCHANT_IDS).toEqual(['sharpened', 'efficient', 'reinforced']);
  });

  it('maps upgrade tiers and only allows upgrades where a next tier exists', () => {
    expect(nextTierItem(ItemId.WoodenPickaxe)).toBe(ItemId.StonePickaxe);
    expect(nextTierItem(ItemId.StonePickaxe)).toBe(ItemId.CrystalPickaxe);
    expect(nextTierItem(ItemId.StoneSword)).toBe(ItemId.CrystalSword);
    expect(nextTierItem(ItemId.StoneAxe)).toBeNull();
    expect(nextTierItem(ItemId.GoldPickaxe)).toBeNull();
    expect(nextTierItem(ItemId.CrystalPickaxe)).toBeNull();
  });

  it('uses tool tier and missing durability as cost inputs', () => {
    const damagedWood = freshTool(ItemId.WoodenPickaxe, 40);
    const damagedStone = freshTool(ItemId.StonePickaxe, 40);
    const woodCost = repairCost(damagedWood)!;
    const stoneCost = repairCost(damagedStone)!;
    expect(woodCost.id).toBe(ItemId.GoldIngot);
    expect(stoneCost.count).toBeGreaterThan(woodCost.count);

    const intact = freshTool(ItemId.WoodenPickaxe, 60);
    expect(repairCost(intact)).toBeNull();
    expect(canRepair(freshTool(ItemId.WoodenPickaxe, 40))).toBe(true);
    expect(canRepair(intact)).toBe(false);

    expect(enchantCost(ItemId.WoodenPickaxe)).toEqual({ id: ItemId.AmethystShard, count: 2 });
    expect(enchantCost(ItemId.CrystalPickaxe)!.count)
      .toBeGreaterThan(enchantCost(ItemId.WoodenPickaxe)!.count);
    expect(enchantCost(ItemId.OakPlanks)).toBeNull();

    expect(upgradeCost(ItemId.WoodenPickaxe)).toEqual({ id: ItemId.Cobblestone, count: 6 });
    expect(upgradeCost(ItemId.StonePickaxe)).toEqual({ id: ItemId.CrystalShard, count: 4 });
    expect(upgradeCost(ItemId.GoldPickaxe)).toBeNull();
  });

  it('requires an intact tool before enchanting or upgrading', () => {
    const damaged = freshTool(ItemId.WoodenPickaxe, 40);
    expect(canEnchant(damaged)).toBe(false);
    expect(canUpgrade(damaged)).toBe(false);

    const intact = freshTool(ItemId.WoodenPickaxe, 60);
    expect(canEnchant(intact)).toBe(true);
    expect(canUpgrade(intact)).toBe(true);

    const enchanted = { ...freshTool(ItemId.WoodenPickaxe, 60), enchant: 'sharpened' as const };
    expect(canEnchant(enchanted)).toBe(false);
    expect(canUpgrade(enchanted)).toBe(true);
  });

  it('repairs atomically: payment in, full durability out', () => {
    const inventory = inventoryWith(ItemId.WoodenPickaxe, 40, [[ItemId.GoldIngot, 1]]);
    expect(applyRepair(inventory, 0)).toBe(true);
    expect(inventory.getSlot(0)!.durability).toBe(60);
    expect(inventory.countItem(ItemId.GoldIngot)).toBe(0);

    // No gold: repair fails and durability is untouched.
    const broke = inventoryWith(ItemId.WoodenPickaxe, 40, []);
    expect(applyRepair(broke, 0)).toBe(false);
    expect(broke.getSlot(0)!.durability).toBe(40);
  });

  it('enchants atomically and only once', () => {
    const inventory = inventoryWith(ItemId.StonePickaxe, 132, [[ItemId.AmethystShard, 3]]);
    expect(applyEnchant(inventory, 0, 'efficient')).toBe(true);
    expect(inventory.getSlot(0)!.enchant).toBe('efficient');
    expect(inventory.countItem(ItemId.AmethystShard)).toBe(0);

    // Second enchant on the same tool is rejected without charging.
    inventory.setSlot(2, { id: ItemId.AmethystShard, count: 9 });
    expect(applyEnchant(inventory, 0, 'sharpened')).toBe(false);
    expect(inventory.getSlot(0)!.enchant).toBe('efficient');
    expect(inventory.countItem(ItemId.AmethystShard)).toBe(9);

    // Damaged tools cannot be enchanted.
    const damaged = inventoryWith(ItemId.StonePickaxe, 50, [[ItemId.AmethystShard, 9]]);
    expect(applyEnchant(damaged, 0, 'sharpened')).toBe(false);
    expect(damaged.getSlot(0)!.enchant).toBeUndefined();
  });

  it('upgrades in place, carrying durability and any enchant', () => {
    const inventory = inventoryWith(ItemId.WoodenPickaxe, 60, [[ItemId.Cobblestone, 6]]);
    inventory.setSlot(1, { id: ItemId.Cobblestone, count: 6 });
    expect(applyUpgrade(inventory, 0)).toBe(true);
    const upgraded = inventory.getSlot(0)!;
    expect(upgraded.id).toBe(ItemId.StonePickaxe);
    expect(upgraded.durability).toBe(60);
    expect(inventory.countItem(ItemId.Cobblestone)).toBe(0);

    // Enchant carries across the tier change.
    const enchanted = inventoryWith(ItemId.WoodenPickaxe, 60, [[ItemId.Cobblestone, 6]]);
    enchanted.setSlot(0, { ...freshTool(ItemId.WoodenPickaxe, 60), enchant: 'sharpened' });
    expect(applyUpgrade(enchanted, 0)).toBe(true);
    expect(enchanted.getSlot(0)!.enchant).toBe('sharpened');
    expect(enchanted.getSlot(0)!.id).toBe(ItemId.StonePickaxe);

    // Damaged tools cannot be upgraded.
    const damaged = inventoryWith(ItemId.WoodenPickaxe, 40, [[ItemId.Cobblestone, 6]]);
    expect(applyUpgrade(damaged, 0)).toBe(false);
    expect(damaged.getSlot(0)!.id).toBe(ItemId.WoodenPickaxe);
  });

  it('applies enchant effects through the shared read sites', () => {
    const plain = { id: ItemId.StoneSword, count: 1, durability: 125 };
    const sharp = { ...plain, enchant: 'sharpened' as const };
    expect(getAttackDamage(plain)).toBe(6);
    expect(getAttackDamage(sharp)).toBe(8);

    const pick = { id: ItemId.WoodenPickaxe, count: 1, durability: 60 };
    const fast = { ...pick, enchant: 'efficient' as const };
    const base = getMiningStats(BlockId.Stone, pick).durationSeconds;
    const boosted = getMiningStats(BlockId.Stone, fast).durationSeconds;
    expect(boosted).toBeLessThan(base);
    expect(base / boosted).toBeCloseTo(2, 5);
    // Efficiency only helps when the tool matches the block.
    const dirtBase = getMiningStats(BlockId.Dirt, pick).durationSeconds;
    const dirtBoosted = getMiningStats(BlockId.Dirt, fast).durationSeconds;
    expect(dirtBoosted).toBe(dirtBase);
  });

  it('reinforced tools preserve durability half the time', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, { id: ItemId.StonePickaxe, count: 1, durability: 50, enchant: 'reinforced' });

    const random = vi.spyOn(Math, 'random');
    try {
      random.mockReturnValue(0.1);
      expect(inventory.damageTool(0)).toBe(false);
      expect(inventory.getSlot(0)!.durability).toBe(50);

      random.mockReturnValue(0.9);
      expect(inventory.damageTool(0)).toBe(false);
      expect(inventory.getSlot(0)!.durability).toBe(49);
    } finally {
      random.mockRestore();
    }
  });
});
