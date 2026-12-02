import { Inventory } from '../items/Inventory';
import { ItemId } from '../items/Item';
import { TextureAtlas } from '../rendering/TextureAtlas';
import {
  executeTrade,
  type TradeSession,
  type TradeTable,
  TRADE_TABLES,
} from '../trading/TradeTables';
import { renderItemStackIntoSlot } from './Hotbar';

/**
 * Wanderer trade screen: renders a typed trade table against the player's
 * inventory counts. Click-to-trade; affordability is re-checked atomically
 * (room check before consume) so a full inventory can never eat the payment.
 */
export class TradeModal {
  public isOpen = false;

  private readonly modalEl = document.getElementById('trade-modal')!;
  private readonly listEl = document.getElementById('trade-offer-list')!;
  private readonly titleEl = document.getElementById('trade-modal-title')!;
  private session: TradeSession | null = null;

  constructor(
    private readonly inventory: Inventory,
    private readonly atlas: TextureAtlas,
    private readonly onTraded: () => void,
    onRequestClose: () => void
  ) {
    document.getElementById('trade-close-btn')!.addEventListener('click', onRequestClose);
    this.inventory.onChange(() => {
      if (this.isOpen) this.renderOffers();
    });
  }

  public open(session: TradeSession): boolean {
    const table = TRADE_TABLES[session.tableId];
    if (!table) return false;
    this.session = session;
    this.titleEl.textContent = `Wanderer · ${table.name}`;
    this.isOpen = true;
    this.modalEl.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (this.isOpen) this.modalEl.classList.add('opened');
    });
    this.renderOffers();
    return true;
  }

  public close(): void {
    if (!this.isOpen) return;
    this.session = null;
    this.isOpen = false;
    this.modalEl.classList.remove('opened');
    this.modalEl.classList.add('hidden');
    this.listEl.innerHTML = '';
  }

  private renderOffers(): void {
    const table = this.currentTable();
    if (!table) return;
    this.listEl.innerHTML = '';

    table.offers.forEach((offer, index) => {
      const row = document.createElement('div');
      row.className = 'trade-offer';

      row.appendChild(this.slotElement(offer.give.id, offer.give.count));
      const arrow = document.createElement('span');
      arrow.className = 'trade-arrow';
      arrow.textContent = '→';
      row.appendChild(arrow);
      row.appendChild(this.slotElement(offer.receive.id, offer.receive.count));

      const have = document.createElement('span');
      have.className = 'trade-have';
      have.textContent = `Have ${this.inventory.countItem(offer.give.id)}`;
      row.appendChild(have);

      const stock = this.session?.stockAt(index) ?? 0;
      const stockBadge = document.createElement('span');
      stockBadge.className = stock > 0 ? 'trade-stock' : 'trade-stock sold-out';
      stockBadge.textContent = stock > 0 ? `Stock ${stock}` : 'Sold out';
      row.appendChild(stockBadge);

      const button = document.createElement('button');
      button.className = 'voxel-button trade-btn';
      button.type = 'button';
      button.textContent = stock > 0 ? 'Trade' : 'Sold out';
      button.disabled = stock <= 0
        || !this.canExecute(offer.give.id, offer.give.count, offer.receive.id, offer.receive.count);
      button.addEventListener('click', () => this.execute(index));
      row.appendChild(button);

      this.listEl.appendChild(row);
    });
  }

  private slotElement(id: ItemId, count: number): HTMLElement {
    const slot = document.createElement('div');
    slot.className = 'trade-slot';
    renderItemStackIntoSlot(slot, { id, count }, this.atlas);
    const label = document.createElement('span');
    label.className = 'trade-count';
    label.textContent = `×${count}`;
    slot.appendChild(label);
    return slot;
  }

  private canExecute(giveId: ItemId, giveCount: number, receiveId: ItemId, receiveCount: number): boolean {
    return this.inventory.countItem(giveId) >= giveCount
      && this.inventory.hasRoomFor(receiveId, receiveCount);
  }

  private execute(index: number): void {
    const session = this.session;
    const table = this.currentTable();
    const offer = table?.offers[index];
    if (!session || !table || !offer) return;
    if (session.stockAt(index) <= 0) return;
    if (!executeTrade(this.inventory, offer)) return;
    session.recordSale(index);
    this.onTraded();
    // Inventory change listener re-renders affordability, counts, and stock.
  }

  private currentTable(): TradeTable | null {
    return this.session ? TRADE_TABLES[this.session.tableId] ?? null : null;
  }
}
