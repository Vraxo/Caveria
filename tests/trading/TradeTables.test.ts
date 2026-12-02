import { describe, expect, it } from 'vitest';
import { Inventory } from '../../src/items/Inventory';
import { ITEMS, ItemId } from '../../src/items/Item';
import {
  advanceRestock,
  createStockState,
  executeTrade,
  fullStock,
  isTradeTableId,
  pickTradeTable,
  recordSale,
  sanitizeStockState,
  TRADE_RESTOCK_SECONDS,
  TRADE_TABLES,
  TRADE_TABLE_IDS,
  validateTradeTables,
} from '../../src/trading/TradeTables';

describe('trade tables', () => {
  it('ships a valid catalog of typed offers', () => {
    expect(() => validateTradeTables()).not.toThrow();
    expect(TRADE_TABLE_IDS.length).toBeGreaterThanOrEqual(3);
    for (const id of TRADE_TABLE_IDS) {
      expect(TRADE_TABLES[id].id).toBe(id);
      expect(isTradeTableId(id)).toBe(true);
    }
    expect(isTradeTableId('unknown-table')).toBe(false);
  });

  it('references existing items with positive integer counts on both sides', () => {
    for (const table of Object.values(TRADE_TABLES)) {
      for (const offer of table.offers) {
        expect(ITEMS[offer.give.id]).toBeDefined();
        expect(ITEMS[offer.receive.id]).toBeDefined();
        expect(offer.give.count).toBeGreaterThan(0);
        expect(offer.receive.count).toBeGreaterThan(0);
        expect(Number.isInteger(offer.give.count)).toBe(true);
        expect(Number.isInteger(offer.receive.count)).toBe(true);
        expect(Number.isInteger(offer.stock)).toBe(true);
        expect(offer.stock).toBeGreaterThan(0);
        // Trades are exchanges, not gifts.
        expect(offer.give.id).not.toBe(offer.receive.id);
      }
    }
  });

  it('picks only catalog table ids', () => {
    for (let i = 0; i < 20; i++) {
      expect(isTradeTableId(pickTradeTable())).toBe(true);
    }
    expect(pickTradeTable(() => 0)).toBe(TRADE_TABLE_IDS[0]);
    expect(pickTradeTable(() => 0.999)).toBe(TRADE_TABLE_IDS[TRADE_TABLE_IDS.length - 1]);
  });

  it('checks payment room before consuming (Inventory.hasRoomFor)', () => {
    const inventory = new Inventory();
    expect(inventory.hasRoomFor(ItemId.GoldIngot, 1)).toBe(true);
    expect(inventory.hasRoomFor(ItemId.GoldIngot, 0)).toBe(false);

    // Fill every slot with a partial stack of one item, leaving no empty slot.
    const stack = { id: ItemId.Cobblestone, count: 63 };
    for (let slot = 0; slot < inventory.slots.length; slot++) {
      inventory.setSlot(slot, { ...stack });
    }
    // Merging into partial stacks leaves exactly one free unit per slot.
    const room = inventory.slots.length;
    expect(inventory.hasRoomFor(ItemId.Cobblestone, room)).toBe(true);
    expect(inventory.hasRoomFor(ItemId.Cobblestone, room + 1)).toBe(false);
    // A different item has no merge target and no empty slot.
    expect(inventory.hasRoomFor(ItemId.GoldIngot, 1)).toBe(false);
  });

  it('executes trades atomically (payment in, goods out, no loss on failure)', () => {
    const inventory = new Inventory();
    inventory.setSlot(0, { id: ItemId.Cobblestone, count: 16 });
    const offer = TRADE_TABLES['wanderer-provisions'].offers[0];
    expect(offer.give).toEqual({ id: ItemId.Cobblestone, count: 16 });

    expect(executeTrade(inventory, offer)).toBe(true);
    expect(inventory.countItem(ItemId.Cobblestone)).toBe(0);
    expect(inventory.countItem(offer.receive.id)).toBe(offer.receive.count);

    // Insufficient payment: nothing happens.
    expect(executeTrade(inventory, offer)).toBe(false);
    expect(inventory.countItem(offer.receive.id)).toBe(offer.receive.count);

    // Full inventory: payment is never consumed for goods that cannot fit.
    const full = new Inventory();
    for (let slot = 0; slot < full.slots.length; slot++) {
      full.setSlot(slot, { id: ItemId.Cobblestone, count: 64 });
    }
    const receiveId = ItemId.GoldIngot;
    const goldOffer = { give: { id: ItemId.Cobblestone, count: 1 }, receive: { id: receiveId, count: 1 }, stock: 1 };
    expect(full.hasRoomFor(receiveId, 1)).toBe(false);
    expect(executeTrade(full, goldOffer)).toBe(false);
    expect(full.countItem(ItemId.Cobblestone)).toBe(64 * full.slots.length);
  });
});

describe('trade stock and restock', () => {
  const table = TRADE_TABLES['wanderer-provisions'];

  it('starts each NPC at full catalog stock', () => {
    const state = createStockState(table);
    expect(state.stocks).toEqual(fullStock(table));
    expect(state.stocks).toEqual([6, 4, 2]);
    expect(state.restockTimer).toBe(0);
  });

  it('decrements per sale and schedules one restock cycle on sellout', () => {
    const state = createStockState(table);
    recordSale(state, table, 0);
    expect(state.stocks[0]).toBe(5);
    expect(state.restockTimer).toBe(0);

    // Sell the last unit: the restock timer starts exactly once.
    state.stocks[0] = 1;
    recordSale(state, table, 0);
    expect(state.stocks[0]).toBe(0);
    expect(state.restockTimer).toBe(TRADE_RESTOCK_SECONDS);

    // Further sales on other offers do not restart a running cycle.
    state.stocks[1] = 1;
    recordSale(state, table, 1);
    expect(state.restockTimer).toBe(TRADE_RESTOCK_SECONDS);

    // Empty or unknown offers are no-ops.
    recordSale(state, table, 0);
    recordSale(state, table, 99);
    expect(state.stocks[0]).toBe(0);
    expect(state.stocks).toEqual([0, 0, 2]);
  });

  it('refills every offer when the restock timer expires', () => {
    const state = createStockState(table);
    state.stocks[2] = 0;
    state.restockTimer = TRADE_RESTOCK_SECONDS;
    advanceRestock(state, table, 100);
    expect(state.restockTimer).toBe(TRADE_RESTOCK_SECONDS - 100);
    expect(state.stocks[2]).toBe(0);

    advanceRestock(state, table, 200);
    expect(state.restockTimer).toBe(0);
    expect(state.stocks).toEqual(fullStock(table));

    // Idle state never ticks below zero or refills needlessly.
    advanceRestock(state, table, 50);
    expect(state.restockTimer).toBe(0);
    expect(state.stocks).toEqual(fullStock(table));
  });

  it('sanitizes saved stock state and refills malformed saves', () => {
    const full = sanitizeStockState(undefined, table);
    expect(full.stocks).toEqual(fullStock(table));
    expect(full.restockTimer).toBe(0);

    const garbage = sanitizeStockState({ stocks: 'nope', restockTimer: -4 }, table);
    expect(garbage.stocks).toEqual(fullStock(table));
    expect(garbage.restockTimer).toBe(0);

    // Clamps into per-offer range; a wrong-length array refills instead.
    const partial = sanitizeStockState(
      { stocks: [3, 99, 'x'], restockTimer: TRADE_RESTOCK_SECONDS * 10 },
      table
    );
    expect(partial.stocks).toEqual([3, 4, 2]);
    expect(partial.restockTimer).toBe(TRADE_RESTOCK_SECONDS);
    expect(
      sanitizeStockState({ stocks: [1, 2, 3, 4], restockTimer: 10 }, table).stocks
    ).toEqual(fullStock(table));

    // Well-formed state round-trips.
    const state = createStockState(table);
    recordSale(state, table, 1);
    const roundTrip = sanitizeStockState(
      { stocks: [...state.stocks], restockTimer: state.restockTimer },
      table
    );
    expect(roundTrip.stocks).toEqual(state.stocks);
    expect(roundTrip.restockTimer).toBe(state.restockTimer);
  });
});
