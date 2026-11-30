import { BlockId } from '../content/BlockId';
import { ItemId } from '../items/ItemTypes';

/** Broad buckets used to group the pause-screen list; kept deliberately small. */
export type AdvancementCategory = 'mining' | 'crafting' | 'exploration' | 'combat';

export interface AdvancementDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: AdvancementCategory;
}

/**
 * Stable advancement IDs. Append-only: persisted saves reference these strings,
 * so never rename or remove one — add new entries instead.
 */
export const ADVANCEMENT_IDS = [
  'mine-stone',
  'mine-coal',
  'mine-gold',
  'craft-item',
  'craft-pickaxe',
  'visit-meadows',
  'visit-oak-forest',
  'visit-desert-dunes',
  'visit-snowy-taiga',
  'visit-alpine-peaks',
  'visit-dripstone-depths',
  'visit-crystal-geode-hall',
  'visit-lush-bioluminescent-cavern',
  'defeat-mob',
] as const;

export type AdvancementId = typeof ADVANCEMENT_IDS[number];

export const ADVANCEMENTS: Readonly<Record<AdvancementId, AdvancementDefinition>> = {
  'mine-stone': {
    id: 'mine-stone',
    title: 'First Stone',
    description: 'Break a block of stone.',
    category: 'mining',
  },
  'mine-coal': {
    id: 'mine-coal',
    title: 'Coal',
    description: 'Mine a block of coal ore.',
    category: 'mining',
  },
  'mine-gold': {
    id: 'mine-gold',
    title: 'Gold',
    description: 'Mine a block of gold ore.',
    category: 'mining',
  },
  'craft-item': {
    id: 'craft-item',
    title: 'Handiwork',
    description: 'Craft an item on a crafting grid.',
    category: 'crafting',
  },
  'craft-pickaxe': {
    id: 'craft-pickaxe',
    title: 'Pickaxe',
    description: 'Craft a pickaxe.',
    category: 'crafting',
  },
  'visit-meadows': {
    id: 'visit-meadows',
    title: 'Meadows',
    description: 'Set foot in the Meadows.',
    category: 'exploration',
  },
  'visit-oak-forest': {
    id: 'visit-oak-forest',
    title: 'Oak Forest',
    description: 'Set foot in an Oak Forest.',
    category: 'exploration',
  },
  'visit-desert-dunes': {
    id: 'visit-desert-dunes',
    title: 'Desert Dunes',
    description: 'Set foot in the Desert Dunes.',
    category: 'exploration',
  },
  'visit-snowy-taiga': {
    id: 'visit-snowy-taiga',
    title: 'Snowy Taiga',
    description: 'Set foot in the Snowy Taiga.',
    category: 'exploration',
  },
  'visit-alpine-peaks': {
    id: 'visit-alpine-peaks',
    title: 'Alpine Peaks',
    description: 'Set foot in the Alpine Peaks.',
    category: 'exploration',
  },
  'visit-dripstone-depths': {
    id: 'visit-dripstone-depths',
    title: 'Dripstone Depths',
    description: 'Descend into the Dripstone Depths.',
    category: 'exploration',
  },
  'visit-crystal-geode-hall': {
    id: 'visit-crystal-geode-hall',
    title: 'Crystal Geode Hall',
    description: 'Descend into the Crystal Geode Hall.',
    category: 'exploration',
  },
  'visit-lush-bioluminescent-cavern': {
    id: 'visit-lush-bioluminescent-cavern',
    title: 'Lush Bioluminescent Cavern',
    description: 'Descend into the Lush Bioluminescent Cavern.',
    category: 'exploration',
  },
  'defeat-mob': {
    id: 'defeat-mob',
    title: 'First Fight',
    description: 'Defeat a creature in combat.',
    category: 'combat',
  },
};

/** Mining advancements keyed by the block that was broken. */
export const MINING_ADVANCEMENTS_BY_BLOCK: Readonly<Partial<Record<BlockId, AdvancementId>>> = {
  [BlockId.Stone]: 'mine-stone',
  [BlockId.CoalOre]: 'mine-coal',
  [BlockId.GoldOre]: 'mine-gold',
};

/** The pickaxe items that satisfy the craft-pickaxe advancement. */
export const CRAFT_PICKAXE_ITEMS: ReadonlySet<ItemId> = new Set([
  ItemId.WoodenPickaxe,
  ItemId.StonePickaxe,
  ItemId.CrystalPickaxe,
  ItemId.GoldPickaxe,
]);

/** Exploration advancements keyed by the biome label returned by TerrainGen. */
export const VISIT_ADVANCEMENTS_BY_BIOME: Readonly<Record<string, AdvancementId>> = {
  Meadows: 'visit-meadows',
  'Oak Forest': 'visit-oak-forest',
  'Desert Dunes': 'visit-desert-dunes',
  'Snowy Taiga': 'visit-snowy-taiga',
  'Alpine Peaks': 'visit-alpine-peaks',
  'Dripstone Depths': 'visit-dripstone-depths',
  'Crystal Geode Hall': 'visit-crystal-geode-hall',
  'Lush Bioluminescent Cavern': 'visit-lush-bioluminescent-cavern',
};

export interface AdvancementListEntry {
  readonly id: AdvancementId;
  readonly title: string;
  readonly description: string;
  readonly category: AdvancementCategory;
  readonly unlocked: boolean;
}

export function isAdvancementId(value: string): value is AdvancementId {
  return (ADVANCEMENT_IDS as readonly string[]).includes(value);
}
