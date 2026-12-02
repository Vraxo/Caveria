import { Inventory } from '../items/Inventory';
import { ITEMS, ItemId } from '../items/Item';

/** One typed exchange in a wanderer's trade table. */
export interface TradeOffer {
  readonly give: { readonly id: ItemId; readonly count: number };
  readonly receive: { readonly id: ItemId; readonly count: number };
  /** Trades available per restock cycle for this NPC. */
  readonly stock: number;
}

/** Per-NPC stock: remaining trades per offer plus the pending restock timer. */
export interface TradeStockState {
  stocks: number[];
  restockTimer: number;
}

/**
 * Live handle TradeModal uses to read and decrement the interacting NPC's
 * stock; closes over the wanderer instance so each NPC stocks independently.
 */
export interface TradeSession {
  readonly tableId: string;
  /** Remaining trades for an offer index (0 = sold out). */
  stockAt(index: number): number;
  /** Applies one successful sale (decrement + restock scheduling). */
  recordSale(index: number): void;
}

/** Seconds from an offer selling out until every offer refills. */
export const TRADE_RESTOCK_SECONDS = 240;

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
      { give: { id: ItemId.Cobblestone, count: 16 }, receive: { id: ItemId.Torch, count: 4 }, stock: 6 },
      { give: { id: ItemId.Sand, count: 8 }, receive: { id: ItemId.Glass, count: 2 }, stock: 4 },
      { give: { id: ItemId.Coal, count: 3 }, receive: { id: ItemId.GoldIngot, count: 1 }, stock: 2 },
    ],
  },
  'wanderer-materials': {
    id: 'wanderer-materials',
    name: 'Materials',
    offers: [
      { give: { id: ItemId.OakLog, count: 8 }, receive: { id: ItemId.WovenFiber, count: 2 }, stock: 4 },
      { give: { id: ItemId.CaveBerries, count: 6 }, receive: { id: ItemId.HealingPoultice, count: 1 }, stock: 3 },
      { give: { id: ItemId.AmethystShard, count: 2 }, receive: { id: ItemId.CrystalShard, count: 3 }, stock: 3 },
    ],
  },
  'wanderer-curios': {
    id: 'wanderer-curios',
    name: 'Curios',
    offers: [
      { give: { id: ItemId.GoldIngot, count: 2 }, receive: { id: ItemId.AmethystShard, count: 3 }, stock: 3 },
      { give: { id: ItemId.CrystalShard, count: 4 }, receive: { id: ItemId.GlowCrystal, count: 1 }, stock: 2 },
      { give: { id: ItemId.Wool, count: 3 }, receive: { id: ItemId.GoldIngot, count: 1 }, stock: 2 },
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

/** Full catalog stock for a table, one entry per offer. */
export function fullStock(table: TradeTable): number[] {
  return table.offers.map((offer) => offer.stock);
}

export function createStockState(table: TradeTable): TradeStockState {
  return { stocks: fullStock(table), restockTimer: 0 };
}

/**
 * Applies one sale: decrements the offer and starts a restock cycle the first
 * time an offer sells out. No-op on bad indexes or already-empty stock.
 */
export function recordSale(state: TradeStockState, table: TradeTable, offerIndex: number): void {
  const offer = table.offers[offerIndex];
  if (!offer) return;
  if ((state.stocks[offerIndex] ?? 0) <= 0) return;
  state.stocks[offerIndex] -= 1;
  if (state.stocks[offerIndex] === 0 && state.restockTimer <= 0) {
    state.restockTimer = TRADE_RESTOCK_SECONDS;
  }
}

/** Ticks the restock timer; on expiry every offer refills to catalog stock. */
export function advanceRestock(state: TradeStockState, table: TradeTable, dt: number): void {
  if (state.restockTimer <= 0) return;
  state.restockTimer -= dt;
  if (state.restockTimer <= 0) {
    state.restockTimer = 0;
    state.stocks = fullStock(table);
  }
}

/** Save-data gate: well-formed stock arrays clamp into range; anything else refills. */
export function sanitizeStockState(value: unknown, table: TradeTable): TradeStockState {
  if (!value || typeof value !== 'object') return createStockState(table);
  const raw = value as { stocks?: unknown; restockTimer?: unknown };
  const savedStocks = raw.stocks;
  const stocks = Array.isArray(savedStocks) && savedStocks.length === table.offers.length
    ? table.offers.map((offer, index) => {
      const entry: unknown = savedStocks[index];
      if (typeof entry !== 'number' || !Number.isFinite(entry)) return offer.stock;
      return Math.max(0, Math.min(offer.stock, Math.floor(entry)));
    })
    : fullStock(table);
  const restockTimer =
    typeof raw.restockTimer === 'number'
    && Number.isFinite(raw.restockTimer)
    && raw.restockTimer > 0
      ? Math.min(TRADE_RESTOCK_SECONDS, raw.restockTimer)
      : 0;
  return { stocks, restockTimer };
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
      if (!Number.isInteger(offer.stock) || offer.stock < 1) {
        throw new Error(`Invalid trade stock in ${table.id}: ${offer.stock}`);
      }
    }
  }
}
