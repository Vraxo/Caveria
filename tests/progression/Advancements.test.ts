import { describe, expect, it } from 'vitest';
import {
  ADVANCEMENTS,
  ADVANCEMENT_IDS,
  CRAFT_PICKAXE_ITEMS,
  MINING_ADVANCEMENTS_BY_BLOCK,
  VISIT_ADVANCEMENTS_BY_BIOME,
  isAdvancementId,
} from '../../src/progression/Advancements';
import { AdvancementTracker } from '../../src/progression/AdvancementTracker';
import { BlockId } from '../../src/content/BlockId';
import { ItemId } from '../../src/items/ItemTypes';

describe('advancement catalog', () => {
  it('has a unique, fully described entry for every ID', () => {
    expect(new Set(ADVANCEMENT_IDS).size).toBe(ADVANCEMENT_IDS.length);
    for (const id of ADVANCEMENT_IDS) {
      const definition = ADVANCEMENTS[id];
      expect(definition, id).toBeDefined();
      expect(definition.id).toBe(id);
      expect(definition.title.length).toBeGreaterThan(0);
      expect(definition.description.length).toBeGreaterThan(0);
      expect(['mining', 'crafting', 'exploration', 'combat']).toContain(definition.category);
    }
  });

  it('maps blocks, pickaxes, and biome labels onto catalog IDs', () => {
    for (const id of Object.values(MINING_ADVANCEMENTS_BY_BLOCK)) {
      expect(isAdvancementId(id!)).toBe(true);
    }
    for (const id of Object.values(VISIT_ADVANCEMENTS_BY_BIOME)) {
      expect(isAdvancementId(id)).toBe(true);
    }
    expect(MINING_ADVANCEMENTS_BY_BLOCK[BlockId.Stone]).toBe('mine-stone');
    expect(MINING_ADVANCEMENTS_BY_BLOCK[BlockId.CoalOre]).toBe('mine-coal');
    expect(MINING_ADVANCEMENTS_BY_BLOCK[BlockId.GoldOre]).toBe('mine-gold');
    expect(CRAFT_PICKAXE_ITEMS.has(ItemId.WoodenPickaxe)).toBe(true);
    expect(CRAFT_PICKAXE_ITEMS.has(ItemId.Cobblestone)).toBe(false);
    expect(VISIT_ADVANCEMENTS_BY_BIOME['Meadows']).toBe('visit-meadows');
    expect(VISIT_ADVANCEMENTS_BY_BIOME['Dripstone Depths']).toBe('visit-dripstone-depths');
    expect(isAdvancementId('not-an-advancement')).toBe(false);
  });
});

describe('advancement tracker', () => {
  it('unlocks once, notifies listeners, and reports unlocked IDs in catalog order', () => {
    const tracker = new AdvancementTracker();
    const seen: string[] = [];
    tracker.onUnlock((id) => seen.push(id));

    expect(tracker.unlock('mine-stone')).toBe(true);
    expect(tracker.unlock('mine-stone')).toBe(false);
    expect(tracker.isUnlocked('mine-stone')).toBe(true);
    expect(seen).toEqual(['mine-stone']);

    tracker.onBlockBroken(BlockId.GoldOre);
    tracker.onItemCrafted(ItemId.WoodenPickaxe);
    expect(seen).toEqual(['mine-stone', 'mine-gold', 'craft-pickaxe', 'craft-item']);
    expect(tracker.unlockedIds()).toEqual(['mine-stone', 'mine-gold', 'craft-item', 'craft-pickaxe']);
  });

  it('ignores unknown blocks and biome labels, and only pickaxes satisfy craft-pickaxe', () => {
    const tracker = new AdvancementTracker();
    tracker.onBlockBroken(BlockId.Air);
    tracker.onBlockBroken(BlockId.Bedrock);
    tracker.visitBiome('The Void');
    tracker.onItemCrafted(ItemId.Cobblestone);
    expect(tracker.unlockedIds()).toEqual(['craft-item']);
    expect(tracker.isUnlocked('craft-pickaxe')).toBe(false);
  });

  it('restores only known IDs from saved lists', () => {
    const tracker = new AdvancementTracker(['defeat-mob', 'future-advancement', 'visit-meadows']);
    expect(tracker.unlockedIds()).toEqual(['visit-meadows', 'defeat-mob']);
    expect(tracker.isUnlocked('defeat-mob')).toBe(true);
  });

  it('lists the full catalog with unlocked flags for the pause screen', () => {
    const tracker = new AdvancementTracker(['mine-stone']);
    const entries = tracker.list();
    expect(entries).toHaveLength(ADVANCEMENT_IDS.length);
    expect(entries.find((entry) => entry.id === 'mine-stone')?.unlocked).toBe(true);
    expect(entries.find((entry) => entry.id === 'defeat-mob')?.unlocked).toBe(false);
  });
});
