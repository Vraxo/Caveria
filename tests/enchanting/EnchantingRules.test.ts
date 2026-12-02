import { describe, expect, it, vi } from 'vitest';
import {
  applyEnchant,
  applyRepair,
  applyScrub,
  applyUpgrade,
  canEnchant,
  canRepair,
  canScrub,
  canUpgrade,
  ENCHANT_IDS,
  ENCHANTS,
  enchantCost,
  enchantLevelOf,
  isEnchantId,
  isEnchantableItem,
  MAX_ENCHANT_LEVEL,
  nextTierItem,
  repairCost,
  sanitizeEnchant,
  sanitizeEnchantLevel,
  scrubCost,
  upgradeCost,
} from '../../src/enchanting/EnchantingRules';
import { REINFORCED_PRESERVE_CHANCES } from '../../src/items/ItemTypes';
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

    // Level scales the amethyst cost and clamps into I..III.
    expect(enchantCost(ItemId.WoodenPickaxe, 3)!.count).toBe(6);
    expect(enchantCost(ItemId.StonePickaxe, 2)!.count).toBe(6);
    expect(enchantCost(ItemId.WoodenPickaxe, 0)!.count).toBe(2);
    expect(enchantCost(ItemId.WoodenPickaxe, 99)!.count).toBe(6);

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

  it('scales effects with the enchant level', () => {
    const plain = { id: ItemId.StoneSword, count: 1, durability: 125 };
    expect(getAttackDamage({ ...plain, enchant: 'sharpened', enchantLevel: 2 })).toBe(10);
    expect(getAttackDamage({ ...plain, enchant: 'sharpened', enchantLevel: 3 })).toBe(12);

    const pick = { id: ItemId.WoodenPickaxe, count: 1, durability: 60 };
    const base = getMiningStats(BlockId.Stone, pick).durationSeconds;
    const l3 = getMiningStats(BlockId.Stone, { ...pick, enchant: 'efficient', enchantLevel: 3 })
      .durationSeconds;
    expect(base / l3).toBeCloseTo(4, 5);

    // Reinforced chance rises with level: 65% at II preserves a 0.6 roll…
    const inventory = new Inventory();
    inventory.setSlot(0, {
      id: ItemId.StonePickaxe, count: 1, durability: 50, enchant: 'reinforced', enchantLevel: 2,
    });
    const random = vi.spyOn(Math, 'random');
    try {
      random.mockReturnValue(0.6);
      expect(inventory.damageTool(0)).toBe(false);
      expect(inventory.getSlot(0)!.durability).toBe(50);
      // …while level I (50%) would consume the same roll.
      inventory.setSlot(0, {
        id: ItemId.StonePickaxe, count: 1, durability: 50, enchant: 'reinforced', enchantLevel: 1,
      });
      random.mockReturnValue(0.6);
      expect(inventory.damageTool(0)).toBe(false);
      expect(inventory.getSlot(0)!.durability).toBe(49);
    } finally {
      random.mockRestore();
    }
    expect(REINFORCED_PRESERVE_CHANCES).toEqual([0, 0.5, 0.65, 0.8]);
    expect(MAX_ENCHANT_LEVEL).toBe(3);
    expect(ENCHANTS.reinforced.detailAt(2)).toContain('65%');
    expect(ENCHANTS.sharpened.detailAt(3)).toBe('+6 attack damage');
    expect(ENCHANTS.efficient.detailAt(2)).toContain('3×');
  });

  it('reads enchant levels with legacy defaults and clamping', () => {
    expect(enchantLevelOf({ id: ItemId.StonePickaxe, count: 1 })).toBe(0);
    expect(enchantLevelOf({ id: ItemId.StonePickaxe, count: 1, enchant: 'sharpened' })).toBe(1);
    expect(enchantLevelOf({
      id: ItemId.StonePickaxe, count: 1, enchant: 'sharpened', enchantLevel: 99,
    })).toBe(3);
    expect(enchantLevelOf({
      id: ItemId.StonePickaxe, count: 1, enchant: 'sharpened', enchantLevel: Number.NaN,
    })).toBe(1);

    expect(sanitizeEnchantLevel(undefined)).toBeNull();
    expect(sanitizeEnchantLevel('2')).toBeNull();
    expect(sanitizeEnchantLevel(Number.POSITIVE_INFINITY)).toBeNull();
    expect(sanitizeEnchantLevel(0)).toBe(1);
    expect(sanitizeEnchantLevel(2.7)).toBe(2);
    expect(sanitizeEnchantLevel(99)).toBe(3);
  });

  it('applies enchantments at the chosen level', () => {
    const inventory = inventoryWith(ItemId.WoodenPickaxe, 60, [[ItemId.AmethystShard, 6]]);
    expect(applyEnchant(inventory, 0, 'sharpened', 3)).toBe(true);
    expect(inventory.getSlot(0)!.enchant).toBe('sharpened');
    expect(inventory.getSlot(0)!.enchantLevel).toBe(3);
    expect(inventory.countItem(ItemId.AmethystShard)).toBe(0);

    // Out-of-range levels clamp instead of failing the payment check.
    const clamped = inventoryWith(ItemId.WoodenPickaxe, 60, [[ItemId.AmethystShard, 6]]);
    expect(applyEnchant(clamped, 0, 'efficient', 99)).toBe(true);
    expect(clamped.getSlot(0)!.enchantLevel).toBe(3);

    // Too poor for level III: nothing moves.
    const poor = inventoryWith(ItemId.WoodenPickaxe, 60, [[ItemId.AmethystShard, 3]]);
    expect(applyEnchant(poor, 0, 'sharpened', 3)).toBe(false);
    expect(poor.getSlot(0)!.enchant).toBeUndefined();
    expect(poor.countItem(ItemId.AmethystShard)).toBe(3);
  });

  it('scrubs enchantments for gold, atomically', () => {
    const enchanted = {
      ...freshTool(ItemId.WoodenPickaxe, 40),
      enchant: 'efficient' as const,
      enchantLevel: 2,
    };
    const inventory = new Inventory();
    inventory.setSlot(0, enchanted);
    inventory.setSlot(1, { id: ItemId.GoldIngot, count: 1 });

    expect(canScrub(inventory.getSlot(0))).toBe(true);
    expect(scrubCost(inventory.getSlot(0))).toEqual({ id: ItemId.GoldIngot, count: 1 });
    expect(applyScrub(inventory, 0)).toBe(true);
    expect(inventory.getSlot(0)!.enchant).toBeUndefined();
    expect(inventory.getSlot(0)!.enchantLevel).toBeUndefined();
    expect(inventory.getSlot(0)!.durability).toBe(40);
    expect(inventory.countItem(ItemId.GoldIngot)).toBe(0);

    // No gold: scrub fails and the enchant stays.
    const broke = new Inventory();
    broke.setSlot(0, enchanted);
    expect(applyScrub(broke, 0)).toBe(false);
    expect(broke.getSlot(0)!.enchant).toBe('efficient');

    // Unenchanted tools have nothing to scrub.
    const plain = new Inventory();
    plain.setSlot(0, freshTool(ItemId.WoodenPickaxe, 60));
    plain.setSlot(1, { id: ItemId.GoldIngot, count: 3 });
    expect(canScrub(plain.getSlot(0))).toBe(false);
    expect(applyScrub(plain, 0)).toBe(false);
    expect(plain.countItem(ItemId.GoldIngot)).toBe(3);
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
