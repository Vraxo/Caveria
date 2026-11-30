import { describe, expect, it } from 'vitest';
import { Inventory } from '../../src/items/Inventory';
import { ITEMS, ItemId } from '../../src/items/Item';
import {
  executeTrade,
  isTradeTableId,
  pickTradeTable,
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
    const goldOffer = { give: { id: ItemId.Cobblestone, count: 1 }, receive: { id: receiveId, count: 1 } };
    expect(full.hasRoomFor(receiveId, 1)).toBe(false);
    expect(executeTrade(full, goldOffer)).toBe(false);
    expect(full.countItem(ItemId.Cobblestone)).toBe(64 * full.slots.length);
  });
});
