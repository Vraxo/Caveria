import { rollBlockLoot, validateBlockLootTable, type BlockLootTable } from '../content/loot/BlockLoot';
import { ItemId, type ItemStack } from '../items/ItemTypes';
import type { StructurePlacer, StructureKind } from './StructurePlacer';

/**
 * One-time loot for structure caches, rolled the first time a cache is opened or broken.
 *
 * Rolls are a pure function of `(seed, position)`, so every session agrees on the contents of a
 * given cache, and the rolled stacks live in the normal `ChestManager` snapshot from then on.
 * This module is loaded only for worlds with the `structures` mechanic enabled; `loot-drops`
 * does not gate it (container contents are outside that option, matching fishing and storage).
 */

/** Modest surface-ruin supplies: basic materials, fuel, food, and a tool chance. */
export const SURFACE_RUIN_LOOT: BlockLootTable = Object.freeze([
  { entries: [
    { item: ItemId.Coal, weight: 30, minimum: 2, maximum: 6 },
    { item: ItemId.GoldIngot, weight: 6, minimum: 1, maximum: 2 },
    { item: ItemId.CrystalShard, weight: 3, minimum: 1, maximum: 2 },
  ] },
  { entries: [
    { item: ItemId.Cobblestone, weight: 24, minimum: 4, maximum: 12 },
    { item: ItemId.MossStone, weight: 8, minimum: 2, maximum: 6 },
    { item: ItemId.Glass, weight: 6, minimum: 1, maximum: 4 },
  ] },
  { entries: [
    { item: ItemId.Stick, weight: 16, minimum: 2, maximum: 5 },
    { item: ItemId.Torch, weight: 14, minimum: 2, maximum: 6 },
    { item: ItemId.WovenFiber, weight: 8, minimum: 1, maximum: 3 },
  ] },
  { entries: [
    { item: ItemId.DriedCaveBerries, weight: 12, minimum: 2, maximum: 5 },
    { item: ItemId.SmokedCaveShroom, weight: 8, minimum: 1, maximum: 3 },
    { item: ItemId.CookedEgg, weight: 6, minimum: 1, maximum: 2 },
    { item: ItemId.CaveBerries, weight: 6, minimum: 1, maximum: 3 },
  ] },
  { entries: [
    { item: ItemId.WoodenPickaxe, weight: 5 },
    { item: ItemId.StoneShovel, weight: 4 },
    { item: ItemId.WoodenSword, weight: 4 },
    { item: ItemId.Arrow, weight: 8, minimum: 2, maximum: 6 },
    { item: ItemId.HealingPoultice, weight: 4 },
  ] },
]);

/** Buried-vault caches: richer materials, crystal-tier goods, and equipment. */
export const BURIED_VAULT_LOOT: BlockLootTable = Object.freeze([
  { entries: [
    { item: ItemId.GoldIngot, weight: 16, minimum: 1, maximum: 3 },
    { item: ItemId.CrystalShard, weight: 14, minimum: 2, maximum: 6 },
    { item: ItemId.AmethystShard, weight: 8, minimum: 1, maximum: 3 },
    { item: ItemId.GlowCrystal, weight: 8, minimum: 1, maximum: 2 },
  ] },
  { entries: [
    { item: ItemId.Coal, weight: 16, minimum: 4, maximum: 10 },
    { item: ItemId.Cobblestone, weight: 10, minimum: 6, maximum: 14 },
    { item: ItemId.MossStone, weight: 6, minimum: 3, maximum: 8 },
  ] },
  { entries: [
    { item: ItemId.Arrow, weight: 12, minimum: 3, maximum: 8 },
    { item: ItemId.Torch, weight: 10, minimum: 3, maximum: 8 },
    { item: ItemId.Bow, weight: 4 },
  ] },
  { entries: [
    { item: ItemId.HealingPoultice, weight: 8, minimum: 1, maximum: 3 },
    { item: ItemId.CrystalTonic, weight: 6, minimum: 1, maximum: 2 },
    { item: ItemId.CaveStew, weight: 6, minimum: 1, maximum: 2 },
    { item: ItemId.Antidote, weight: 5, minimum: 1, maximum: 2 },
  ] },
  { entries: [
    { item: ItemId.CrystalPickaxe, weight: 4 },
    { item: ItemId.GoldSword, weight: 5 },
    { item: ItemId.GoldPickaxe, weight: 4 },
    { item: ItemId.StonePickaxe, weight: 6 },
    { item: ItemId.ChitinChestplate, weight: 3 },
  ] },
]);

const LOOT_BY_KIND: Readonly<Record<StructureKind, BlockLootTable>> = {
  ruin: SURFACE_RUIN_LOOT,
  vault: BURIED_VAULT_LOOT,
};

/** Deterministic `mulberry32` stream seeded from the world seed and cache position. */
function seededRandom(seed: number, x: number, y: number, z: number): () => number {
  let state = (
    seed
    ^ Math.imul(x, 374761393)
    ^ Math.imul(y, 668265263)
    ^ Math.imul(z, 1442695041)
  ) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The shape `ChestManager` consumes: positions are classified by the shared placer, and rolls
 * stay deterministic so disabling and re-enabling `structures` cannot change known contents.
 */
export class StructureLootSource {
  constructor(
    private readonly placer: StructurePlacer,
    private readonly seed: number
  ) {}

  public isStructureChest(x: number, y: number, z: number): boolean {
    return this.placer.structureKindAt(x, y, z) !== null;
  }

  public rollStructureLoot(x: number, y: number, z: number): ItemStack[] {
    const kind = this.placer.structureKindAt(x, y, z);
    if (!kind) return [];
    return rollBlockLoot(LOOT_BY_KIND[kind], seededRandom(this.seed, x, y, z));
  }
}

/** Validates both cache tables against the item catalog; used by tests and content checks. */
export function validateStructureLootTables(): void {
  validateBlockLootTable(SURFACE_RUIN_LOOT, 'surface-ruin');
  validateBlockLootTable(BURIED_VAULT_LOOT, 'buried-vault');
}
