import { Inventory } from '../items/Inventory';
import { ITEMS, ItemId, type ItemStack } from '../items/Item';
import type { EnchantId } from '../items/ItemTypes';

export type { EnchantId };

/** One enchantment a tool can carry; at most one per item. */

export interface EnchantInfo {
  readonly id: EnchantId;
  readonly name: string;
  readonly detail: string;
}

export const ENCHANTS: Readonly<Record<EnchantId, EnchantInfo>> = {
  sharpened: { id: 'sharpened', name: 'Sharpened', detail: '+2 attack damage' },
  efficient: { id: 'efficient', name: 'Efficient', detail: 'Breaks matching blocks twice as fast' },
  reinforced: { id: 'reinforced', name: 'Reinforced', detail: '50% chance to preserve durability' },
};

export const ENCHANT_IDS: ReadonlyArray<EnchantId> = ['sharpened', 'efficient', 'reinforced'];

export function isEnchantId(value: unknown): value is EnchantId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ENCHANTS, value);
}

/** Save-data gate: known enchant ids only, and only on enchantable tools. */
export function sanitizeEnchant(value: unknown, itemId: ItemId): EnchantId | null {
  return isEnchantId(value) && isEnchantableItem(itemId) ? value : null;
}

export interface MaterialCost {
  readonly id: ItemId;
  readonly count: number;
}

/** Next tier for upgradeable tools; null when the tool is already at its top tier. */
const UPGRADE_TARGETS: Partial<Record<ItemId, ItemId>> = {
  [ItemId.WoodenPickaxe]: ItemId.StonePickaxe,
  [ItemId.StonePickaxe]: ItemId.CrystalPickaxe,
  [ItemId.WoodenAxe]: ItemId.StoneAxe,
  [ItemId.WoodenShovel]: ItemId.StoneShovel,
  [ItemId.WoodenSword]: ItemId.StoneSword,
  [ItemId.StoneSword]: ItemId.CrystalSword,
};

export function nextTierItem(id: ItemId): ItemId | null {
  return UPGRADE_TARGETS[id] ?? null;
}

/** Enchanting works on tools only (toolTier > 0). */
export function isEnchantableItem(id: ItemId): boolean {
  return (ITEMS[id]?.toolTier ?? 0) > 0;
}

export function isIntact(stack: ItemStack): boolean {
  const max = ITEMS[stack.id].maxDurability;
  return max !== undefined && stack.durability !== undefined && stack.durability >= max;
}

/** Repair cost: scales with tool tier and the fraction of durability missing. */
export function repairCost(stack: ItemStack): MaterialCost | null {
  const def = ITEMS[stack.id];
  if (def.maxDurability === undefined || stack.durability === undefined) return null;
  const missing = Math.max(0, def.maxDurability - stack.durability);
  if (missing <= 0) return null;
  const ratio = missing / def.maxDurability;
  return { id: ItemId.GoldIngot, count: Math.max(1, Math.ceil(ratio * 2 * def.toolTier)) };
}

/** Enchant cost: scales with the tool's own tier. */
export function enchantCost(id: ItemId): MaterialCost | null {
  if (!isEnchantableItem(id)) return null;
  return { id: ItemId.AmethystShard, count: 1 + ITEMS[id].toolTier };
}

/** Upgrade cost: scales with the tier being upgraded into. */
export function upgradeCost(id: ItemId): MaterialCost | null {
  const next = nextTierItem(id);
  if (next === null) return null;
  const targetTier = ITEMS[next].toolTier;
  return targetTier === 2
    ? { id: ItemId.Cobblestone, count: 6 }
    : { id: ItemId.CrystalShard, count: 4 };
}

export function canRepair(stack: ItemStack | null): boolean {
  return stack !== null && repairCost(stack) !== null;
}

/** Enchanting requires an intact, unenchanted tool (durability input). */
export function canEnchant(stack: ItemStack | null): boolean {
  return stack !== null
    && isEnchantableItem(stack.id)
    && stack.enchant === undefined
    && isIntact(stack);
}

/** Upgrading requires an intact tool with a next tier (tier + durability inputs). */
export function canUpgrade(stack: ItemStack | null): boolean {
  return stack !== null
    && nextTierItem(stack.id) !== null
    && isIntact(stack);
}

/**
 * Executes one action against `slot` atomically: all eligibility and cost
 * checks run before any mutation, so a failure never moves materials.
 */
function payAndMutate(
  inventory: Inventory,
  slot: number,
  cost: MaterialCost | null,
  mutate: (stack: ItemStack) => ItemStack | null
): boolean {
  if (!cost) return false;
  const stack = inventory.getSlot(slot);
  if (!stack) return false;
  if (inventory.countItem(cost.id) < cost.count) return false;
  const next = mutate({ ...stack });
  if (!next) return false;
  inventory.consumeItem(cost.id, cost.count);
  inventory.setSlot(slot, next);
  return true;
}

export function applyRepair(inventory: Inventory, slot: number): boolean {
  const stack = inventory.getSlot(slot);
  if (!stack) return false;
  const cost = repairCost(stack);
  return payAndMutate(inventory, slot, cost, (current) => {
    const max = ITEMS[current.id].maxDurability;
    if (max === undefined || current.durability === undefined || current.durability >= max) {
      return null;
    }
    return { ...current, durability: max };
  });
}

export function applyEnchant(inventory: Inventory, slot: number, enchant: EnchantId): boolean {
  const stack = inventory.getSlot(slot);
  if (!stack || !canEnchant(stack)) return false;
  const cost = enchantCost(stack.id);
  return payAndMutate(inventory, slot, cost, (current) => {
    if (!canEnchant(current)) return null;
    return { ...current, enchant };
  });
}

/** Upgrades in place: id changes to the next tier; durability and enchant carry over. */
export function applyUpgrade(inventory: Inventory, slot: number): boolean {
  const stack = inventory.getSlot(slot);
  if (!stack || !canUpgrade(stack)) return false;
  const cost = upgradeCost(stack.id);
  const next = nextTierItem(stack.id);
  if (next === null) return false;
  return payAndMutate(inventory, slot, cost, (current) => {
    if (!canUpgrade(current)) return null;
    return { ...current, id: next };
  });
}
