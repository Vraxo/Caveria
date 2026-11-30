import {
  applyEnchant,
  applyRepair,
  applyUpgrade,
  canEnchant,
  canUpgrade,
  ENCHANTS,
  ENCHANT_IDS,
  enchantCost,
  nextTierItem,
  repairCost,
  upgradeCost,
  type EnchantId,
  type MaterialCost,
} from '../enchanting/EnchantingRules';
import { Inventory, HOTBAR_SIZE, TOTAL_INVENTORY_SLOTS } from '../items/Inventory';
import { ITEMS, type ItemStack } from '../items/Item';
import { TextureAtlas } from '../rendering/TextureAtlas';
import { renderItemStackIntoSlot } from './Hotbar';

interface ActionRow {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly cost: MaterialCost | null;
  readonly eligible: boolean;
  readonly run: () => boolean;
}

/**
 * Enchanting Table screen: the player selects a tool directly from their
 * inventory (no stack is moved), and the action rows apply repair, upgrade,
 * or one enchantment against it. All checks run inside EnchantingRules before
 * any mutation.
 */
export class EnchantModal {
  public isOpen = false;

  private readonly modalEl = document.getElementById('enchant-modal')!;
  private readonly selectedEl = document.getElementById('enchant-selected')!;
  private readonly actionListEl = document.getElementById('enchant-action-list')!;
  private readonly backpackEl = document.getElementById('enchant-backpack-grid')!;
  private readonly hotbarEl = document.getElementById('enchant-hotbar-grid')!;
  private selectedSlot: number | null = null;

  constructor(
    private readonly inventory: Inventory,
    private readonly atlas: TextureAtlas,
    private readonly onApplied: () => void,
    onRequestClose: () => void
  ) {
    document.getElementById('enchant-close-btn')!.addEventListener('click', onRequestClose);
    this.inventory.onChange(() => {
      if (!this.isOpen) return;
      this.validateSelection();
      this.renderAll();
    });
  }

  public open(): boolean {
    this.selectedSlot = null;
    this.isOpen = true;
    this.modalEl.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (this.isOpen) this.modalEl.classList.add('opened');
    });
    this.renderAll();
    return true;
  }

  public close(): void {
    if (!this.isOpen) return;
    this.selectedSlot = null;
    this.isOpen = false;
    this.modalEl.classList.remove('opened');
    this.modalEl.classList.add('hidden');
    this.selectedEl.innerHTML = '';
    this.actionListEl.innerHTML = '';
    this.backpackEl.innerHTML = '';
    this.hotbarEl.innerHTML = '';
  }

  private selectedStack(): ItemStack | null {
    return this.selectedSlot === null ? null : this.inventory.getSlot(this.selectedSlot);
  }

  private validateSelection(): void {
    if (this.selectedSlot === null) return;
    const stack = this.inventory.getSlot(this.selectedSlot);
    if (!stack || ITEMS[stack.id].toolTier <= 0) this.selectedSlot = null;
  }

  private renderAll(): void {
    this.renderSelected();
    this.renderActions();
    this.renderGrid(this.backpackEl, HOTBAR_SIZE, TOTAL_INVENTORY_SLOTS);
    this.renderGrid(this.hotbarEl, 0, HOTBAR_SIZE);
  }

  private renderSelected(): void {
    this.selectedEl.innerHTML = '';
    const stack = this.selectedStack();
    if (!stack) {
      const hint = document.createElement('span');
      hint.className = 'enchant-selected-hint';
      hint.textContent = 'Select a tool from your backpack or hotbar.';
      this.selectedEl.appendChild(hint);
      return;
    }

    const def = ITEMS[stack.id];
    const icon = document.createElement('div');
    icon.className = 'inv-slot enchant-selected-slot';
    renderItemStackIntoSlot(icon, stack, this.atlas);
    this.selectedEl.appendChild(icon);

    const lines = document.createElement('div');
    lines.className = 'enchant-selected-lines';
    const durability = stack.durability !== undefined && def.maxDurability !== undefined
      ? ` · ${stack.durability}/${def.maxDurability} durability`
      : '';
    lines.textContent = `${def.name} · Tier ${def.toolTier}${durability}`;
    if (stack.enchant) {
      const enchantLine = document.createElement('div');
      enchantLine.className = 'enchant-selected-enchant';
      enchantLine.textContent = `${ENCHANTS[stack.enchant].name} — ${ENCHANTS[stack.enchant].detail}`;
      lines.appendChild(enchantLine);
    }
    this.selectedEl.appendChild(lines);
  }

  private renderActions(): void {
    this.actionListEl.innerHTML = '';
    const stack = this.selectedStack();
    if (!stack) {
      const hint = document.createElement('div');
      hint.className = 'enchant-action-hint';
      hint.textContent = 'Repairs, upgrades, and enchanting act on the selected tool.';
      this.actionListEl.appendChild(hint);
      return;
    }

    for (const row of this.buildRows(stack)) {
      this.actionListEl.appendChild(this.rowElement(row));
    }
  }

  private buildRows(stack: ItemStack): ActionRow[] {
    const rows: ActionRow[] = [];

    const repair = repairCost(stack);
    const damaged = repair !== null;
    rows.push({
      key: 'repair',
      label: 'Repair',
      detail: damaged
        ? 'Restores full durability'
        : 'Already at full durability',
      cost: repair,
      eligible: damaged,
      run: () => this.runAction(() => this.selectedSlot !== null
        && applyRepair(this.inventory, this.selectedSlot)),
    });

    const next = nextTierItem(stack.id);
    if (next !== null) {
      const upgrade = upgradeCost(stack.id);
      rows.push({
        key: 'upgrade',
        label: 'Upgrade',
        detail: canUpgrade(stack)
          ? `→ ${ITEMS[next].name}`
          : 'Requires an intact tool',
        cost: upgrade,
        eligible: canUpgrade(stack),
        run: () => this.runAction(() => this.selectedSlot !== null
          && applyUpgrade(this.inventory, this.selectedSlot)),
      });
    }

    for (const enchant of ENCHANT_IDS) {
      rows.push(this.enchantRow(stack, enchant));
    }
    return rows;
  }

  private enchantRow(stack: ItemStack, enchant: EnchantId): ActionRow {
    const info = ENCHANTS[enchant];
    const applied = stack.enchant === enchant;
    const eligible = canEnchant(stack) && !applied;
    let detail = info.detail;
    if (stack.enchant !== undefined && !applied) detail = `Already ${ENCHANTS[stack.enchant].name}`;
    else if (applied) detail = 'Already applied';
    else if (ITEMS[stack.id].toolTier <= 0) detail = 'Tools only';
    else if (!canEnchant(stack)) detail = 'Requires an intact tool';
    return {
      key: `enchant-${enchant}`,
      label: info.name,
      detail,
      cost: enchantCost(stack.id),
      eligible,
      run: () => this.runAction(() => this.selectedSlot !== null
        && applyEnchant(this.inventory, this.selectedSlot, enchant)),
    };
  }

  private runAction(action: () => boolean): boolean {
    if (action()) {
      this.onApplied();
      return true;
    }
    return false;
  }

  private rowElement(row: ActionRow): HTMLElement {
    const el = document.createElement('div');
    el.className = 'trade-offer enchant-action';

    const costSlot = document.createElement('div');
    costSlot.className = 'trade-slot';
    if (row.cost) {
      renderItemStackIntoSlot(costSlot, { id: row.cost.id, count: row.cost.count }, this.atlas);
      const label = document.createElement('span');
      label.className = 'trade-count';
      label.textContent = `×${row.cost.count}`;
      costSlot.appendChild(label);
    }
    el.appendChild(costSlot);

    const text = document.createElement('div');
    text.className = 'enchant-action-text';
    const name = document.createElement('strong');
    name.textContent = row.label;
    const detail = document.createElement('span');
    detail.textContent = row.detail;
    text.appendChild(name);
    text.appendChild(detail);
    el.appendChild(text);

    const have = document.createElement('span');
    have.className = 'trade-have';
    have.textContent = row.cost ? `Have ${this.inventory.countItem(row.cost.id)}` : '';
    el.appendChild(have);

    const button = document.createElement('button');
    button.className = 'voxel-button trade-btn';
    button.type = 'button';
    button.textContent = row.label;
    const affordable = row.cost !== null
      && this.inventory.countItem(row.cost.id) >= row.cost.count;
    button.disabled = !row.eligible || !affordable;
    button.addEventListener('click', () => row.run());
    el.appendChild(button);

    return el;
  }

  private renderGrid(container: HTMLElement, start: number, end: number): void {
    container.innerHTML = '';
    for (let index = start; index < end; index++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'inv-slot';
      const stack = this.inventory.getSlot(index);
      if (this.selectedSlot === index) slotEl.classList.add('enchant-slot-selected');
      renderItemStackIntoSlot(slotEl, stack, this.atlas);
      slotEl.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        if (!stack || ITEMS[stack.id].toolTier <= 0) return;
        this.selectedSlot = this.selectedSlot === index ? null : index;
        this.renderAll();
      });
      container.appendChild(slotEl);
    }
  }
}
