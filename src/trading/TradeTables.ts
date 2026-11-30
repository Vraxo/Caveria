import { Inventory } from '../items/Inventory';
import { ITEMS, ItemId } from '../items/Item';

/** One typed exchange in a wanderer's trade table. */
export interface TradeOffer {
  readonly give: { readonly id: ItemId; readonly count: number };
  readonly receive: { readonly id: ItemId; readonly count: number };
}

export interface TradeTable {
  readonly id: string;
  readonly name: string;
  readonly offers: ReadonlyArray<TradeOffer>;
}

/**
 * The trade catalog. Tables are selected per NPC at spawn and stored in the
 * mob's saved state; append-only IDs keep saved wanderers stable.
 */
export const TRADE_TABLES: Readonly<Record<string, TradeTable>> = {
  'wanderer-provisions': {
    id: 'wanderer-provisions',
    name: 'Provisions',
    offers: [
      { give: { id: ItemId.Cobblestone, count: 16 }, receive: { id: ItemId.Torch, count: 4 } },
      { give: { id: ItemId.Sand, count: 8 }, receive: { id: ItemId.Glass, count: 2 } },
      { give: { id: ItemId.Coal, count: 3 }, receive: { id: ItemId.GoldIngot, count: 1 } },
    ],
  },
  'wanderer-materials': {
    id: 'wanderer-materials',
    name: 'Materials',
    offers: [
      { give: { id: ItemId.OakLog, count: 8 }, receive: { id: ItemId.WovenFiber, count: 2 } },
      { give: { id: ItemId.CaveBerries, count: 6 }, receive: { id: ItemId.HealingPoultice, count: 1 } },
      { give: { id: ItemId.AmethystShard, count: 2 }, receive: { id: ItemId.CrystalShard, count: 3 } },
    ],
  },
  'wanderer-curios': {
    id: 'wanderer-curios',
    name: 'Curios',
    offers: [
      { give: { id: ItemId.GoldIngot, count: 2 }, receive: { id: ItemId.AmethystShard, count: 3 } },
      { give: { id: ItemId.CrystalShard, count: 4 }, receive: { id: ItemId.GlowCrystal, count: 1 } },
      { give: { id: ItemId.Wool, count: 3 }, receive: { id: ItemId.GoldIngot, count: 1 } },
    ],
  },
};

export const TRADE_TABLE_IDS: ReadonlyArray<string> = Object.keys(TRADE_TABLES);

export function isTradeTableId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(TRADE_TABLES, id);
}

/** Picks a random table for a spawned wanderer. */
export function pickTradeTable(random: () => number = Math.random): string {
  const index = Math.floor(random() * TRADE_TABLE_IDS.length);
  return TRADE_TABLE_IDS[Math.min(TRADE_TABLE_IDS.length - 1, index)];
}

/**
 * Executes one offer atomically: verifies payment and receiving room first,
 * then consumes the payment and grants the goods. Returns false with no
 * inventory changes when either check fails (a full inventory can never eat
 * the payment).
 */
export function executeTrade(inventory: Inventory, offer: TradeOffer): boolean {
  if (inventory.countItem(offer.give.id) < offer.give.count) return false;
  if (!inventory.hasRoomFor(offer.receive.id, offer.receive.count)) return false;
  inventory.consumeItem(offer.give.id, offer.give.count);
  inventory.addItem({
    id: offer.receive.id,
    count: offer.receive.count,
  });
  return true;
}

/** Validates catalog integrity: unique IDs, positive counts, known items. */
export function validateTradeTables(): void {
  const seen = new Set<string>();
  for (const table of Object.values(TRADE_TABLES)) {
    if (seen.has(table.id)) throw new Error(`Duplicate trade table id: ${table.id}`);
    seen.add(table.id);
    if (table.offers.length === 0) throw new Error(`Empty trade table: ${table.id}`);
    for (const offer of table.offers) {
      for (const side of [offer.give, offer.receive]) {
        if (!ITEMS[side.id]) throw new Error(`Unknown item in ${table.id}: ${side.id}`);
        if (!Number.isInteger(side.count) || side.count < 1) {
          throw new Error(`Invalid trade count in ${table.id}: ${side.count}`);
        }
      }
    }
  }
}
