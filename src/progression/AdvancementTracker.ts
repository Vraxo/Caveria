import type { BlockId } from '../content/BlockId';
import type { ItemId } from '../items/ItemTypes';
import {
  ADVANCEMENTS,
  ADVANCEMENT_IDS,
  CRAFT_PICKAXE_ITEMS,
  MINING_ADVANCEMENTS_BY_BLOCK,
  VISIT_ADVANCEMENTS_BY_BIOME,
  isAdvancementId,
  type AdvancementId,
  type AdvancementListEntry,
} from './Advancements';

/**
 * Per-world advancement progress. Pure bookkeeping: no DOM, no rendering, and
 * no world access — Game drives it from the existing break/craft/kill hooks and
 * a once-per-second biome probe, and subscribes for unlock notifications.
 */
export class AdvancementTracker {
  private readonly unlocked = new Set<AdvancementId>();
  private readonly unlockListeners: Array<(id: AdvancementId) => void> = [];

  public constructor(initialIds: Iterable<string> = []) {
    for (const id of initialIds) {
      if (isAdvancementId(id)) this.unlocked.add(id);
    }
  }

  /** Registers a listener invoked once per newly unlocked advancement. */
  public onUnlock(listener: (id: AdvancementId) => void): void {
    this.unlockListeners.push(listener);
  }

  public isUnlocked(id: AdvancementId): boolean {
    return this.unlocked.has(id);
  }

  /** The unlocked IDs in catalog order, for save snapshots. */
  public unlockedIds(): AdvancementId[] {
    return ADVANCEMENT_IDS.filter((id) => this.unlocked.has(id));
  }

  /** The full catalog with unlocked flags, for the pause-screen list. */
  public list(): AdvancementListEntry[] {
    return ADVANCEMENT_IDS.map((id) => {
      const definition = ADVANCEMENTS[id];
      return { ...definition, id, unlocked: this.unlocked.has(id) };
    });
  }

  /** Attempts to unlock an advancement; returns false when already earned. */
  public unlock(id: AdvancementId): boolean {
    if (this.unlocked.has(id)) return false;
    this.unlocked.add(id);
    for (const listener of this.unlockListeners) listener(id);
    return true;
  }

  public onBlockBroken(blockId: BlockId): void {
    const advancementId = MINING_ADVANCEMENTS_BY_BLOCK[blockId];
    if (advancementId) this.unlock(advancementId);
  }

  public onItemCrafted(itemId: ItemId): void {
    if (CRAFT_PICKAXE_ITEMS.has(itemId)) this.unlock('craft-pickaxe');
    this.unlock('craft-item');
  }

  public onMobDefeated(): void {
    this.unlock('defeat-mob');
  }

  /** Grants the visit advancement for a biome label, if the catalog has one. */
  public visitBiome(biomeLabel: string): void {
    const advancementId = VISIT_ADVANCEMENTS_BY_BIOME[biomeLabel];
    if (advancementId) this.unlock(advancementId);
  }
}
