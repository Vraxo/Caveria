import { ItemId, ItemStack, createStack } from '../../items/Item';

interface MobLootEntry {
  item: ItemId;
  chance: number;
  minimum: number;
  maximum: number;
  maximumChance?: number;
}

export const MOB_LOOT_TABLES: Readonly<Record<string, ReadonlyArray<MobLootEntry>>> = {
  'crystal-mite': [
    { item: ItemId.AmethystShard, chance: 0.22, minimum: 1, maximum: 1 },
  ],
  'cave-crawler': [
    { item: ItemId.CaveChitin, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.3 },
  ],
  chicken: [
    { item: ItemId.RawChicken, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.2 },
    { item: ItemId.Feather, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.55 },
  ],
  sheep: [
    { item: ItemId.RawMutton, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.5 },
    { item: ItemId.Wool, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.35 },
  ],
  rabbit: [
    { item: ItemId.RawRabbit, chance: 1, minimum: 1, maximum: 1 },
  ],
  camel: [],
  scorpion: [
    { item: ItemId.CaveChitin, chance: 0.65, minimum: 1, maximum: 1 },
  ],
  snake: [],
  lizard: [],
  vulture: [
    { item: ItemId.Feather, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.25 },
  ],
  'polar-bear': [
    { item: ItemId.RawRiverFish, chance: 1, minimum: 1, maximum: 2, maximumChance: 0.6 },
  ],
  wanderer: [
    { item: ItemId.CaveBerries, chance: 0.85, minimum: 1, maximum: 2, maximumChance: 0.4 },
    { item: ItemId.WovenFiber, chance: 0.5, minimum: 1, maximum: 1 },
  ],
  // Dedicated boss loot tier: guaranteed gold plus premium crafting materials.
  'vault-sentinel': [
    { item: ItemId.GoldIngot, chance: 1, minimum: 2, maximum: 4, maximumChance: 0.6 },
    { item: ItemId.AmethystShard, chance: 0.85, minimum: 1, maximum: 3, maximumChance: 0.5 },
    { item: ItemId.CrystalShard, chance: 0.6, minimum: 2, maximum: 4, maximumChance: 0.5 },
    { item: ItemId.HealingPoultice, chance: 0.5, minimum: 1, maximum: 2, maximumChance: 0.4 },
  ],
};

export function rollMobLoot(tableId: string, random: () => number = Math.random): ItemStack[] {
  const entries = MOB_LOOT_TABLES[tableId];
  if (!entries) throw new Error(`Unknown mob loot table: ${tableId}`);
  const drops: ItemStack[] = [];
  for (const entry of entries) {
    if (entry.chance < 1 && random() >= entry.chance) continue;
    const count = entry.minimum === entry.maximum
      ? entry.minimum
      : (random() < (entry.maximumChance ?? 0.5) ? entry.maximum : entry.minimum);
    drops.push(createStack(entry.item, count));
  }
  return drops;
}
