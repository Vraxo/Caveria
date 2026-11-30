import {
  countItems,
  describeRecipe,
  indexRecipes,
  type RecipeAvailability,
} from '../content/recipes/RecipeIndex';
import { matchCraftingGrid } from '../items/Crafting';
import { fillGridFromStock } from '../items/CraftingPlan';
import { HOTBAR_SIZE, Inventory, TOTAL_INVENTORY_SLOTS } from '../items/Inventory';
import { ArmorSlot, ITEMS, ItemId, ItemStack } from '../items/Item';
import { ARMOR_SLOTS, MAX_ARMOR_POINTS, ArmorManager } from '../player/ArmorManager';
import { TextureAtlas } from '../rendering/TextureAtlas';
import { renderItemStackIntoSlot } from './Hotbar';
import {
  bindTouchSlotModeButton,
  positionCursorStack,
  resolveSlotPointerAction,
} from './ModalPointerMode';

/** How many entries each index section shows before the list becomes noise in the inventory panel. */
const MAX_CRAFTABLE_LABELS = 8;
const MAX_NEARLY_CRAFTABLE_LABELS = 4;

export class InventoryModal {
  public isOpen = false;

  private readonly inventory: Inventory;
  private readonly atlas: TextureAtlas;
  private readonly modalEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly craftGridEl: HTMLElement;
  private readonly craftOutputEl: HTMLElement;
  private readonly craftAreaEl: HTMLElement;
  private readonly armorGridEl: HTMLElement;
  private readonly armorBonusEl: HTMLElement;
  private readonly backpackGridEl: HTMLElement;
  private readonly hotbarGridEl: HTMLElement;
  private readonly cursorEl: HTMLElement;
  private readonly recipeHintEl: HTMLElement;
  private readonly recipeIndexEl: HTMLElement;

  private gridSize: 2 | 3 = 2;
  private craftSlots: Array<ItemStack | null> = new Array(9).fill(null);
  private cursorStack: ItemStack | null = null;
  private onDropOverflow?: (stack: ItemStack) => void;
  private onRequestClose?: () => void;

  constructor(
    inventory: Inventory,
    atlas: TextureAtlas,
    private readonly armor: ArmorManager,
    onDropOverflow: (stack: ItemStack) => void,
    onRequestClose: () => void,
    private readonly fishingEnabled = true,
    private readonly craftingEnabled = true,
    private readonly onCraft?: (itemId: ItemId) => void
  ) {
    this.inventory = inventory;
    this.atlas = atlas;
    this.onDropOverflow = onDropOverflow;
    this.onRequestClose = onRequestClose;

    this.modalEl = document.getElementById('inventory-modal')!;
    this.titleEl = document.getElementById('craft-section-title')!;
    this.craftGridEl = document.getElementById('craft-grid')!;
    this.craftOutputEl = document.getElementById('craft-output-slot')!;
    this.craftAreaEl = this.craftGridEl.parentElement!;
    this.craftAreaEl.classList.toggle('crafting-disabled', !this.craftingEnabled);
    this.armorGridEl = document.getElementById('armor-equipment-grid')!;
    this.armorBonusEl = document.getElementById('armor-bonus-label')!;
    this.backpackGridEl = document.getElementById('inv-backpack-grid')!;
    this.hotbarGridEl = document.getElementById('inv-hotbar-grid')!;
    this.cursorEl = document.getElementById('cursor-item')!;
    this.recipeHintEl = document.getElementById('recipe-book-hint')!;
    this.recipeIndexEl = document.getElementById('recipe-index')!;

    this.setupEvents();
    this.inventory.onChange(() => {
      if (this.isOpen) this.renderAll();
    });
  }

  public open(gridSize: 2 | 3): void {
    this.gridSize = gridSize;
    this.isOpen = true;
    this.craftSlots = new Array(gridSize * gridSize).fill(null);
    this.modalEl.classList.remove('hidden');
    this.titleEl.textContent = !this.craftingEnabled
      ? 'Inventory'
      : gridSize === 3 ? 'Crafting Table (3×3)' : 'Hand Crafting (2×2)';
    this.recipeHintEl.textContent = !this.craftingEnabled
      ? 'Crafting and smelting are disabled in this world · Existing items and saved furnace contents remain preserved'
      : !this.fishingEnabled
        ? gridSize === 3
          ? 'Fishing is disabled in this world · Fishing Rod recipes remain available · Crystal Fish Tonic and cooked fish still work'
          : 'Fishing is disabled in this world · Existing fish and rods remain items'
        : gridSize === 3
          ? 'Fishing Rod: Sticks + Woven Fiber · Crystal Fish + Clean Water → Water-Breathing Tonic · Cook fish in a Furnace or Campfire'
          : 'Fishing: Right-Click open water to cast, then reel when BITE appears · Fresh water has better catches · Large pools only';

    this.renderAll();
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.modalEl.classList.add('hidden');
    this.cursorEl.classList.add('hidden');

    // Return any items left on cursor or in crafting grid to inventory (or drop in world if full)
    if (this.cursorStack && this.cursorStack.count > 0) {
      this.returnOrDrop(this.cursorStack);
      this.cursorStack = null;
    }

    for (let i = 0; i < this.craftSlots.length; i++) {
      const s = this.craftSlots[i];
      if (s && s.count > 0) {
        this.returnOrDrop(s);
        this.craftSlots[i] = null;
      }
    }
    this.inventory.notify();
  }

  private returnOrDrop(stack: ItemStack): void {
    this.inventory.addItem(stack);
    if (stack.count > 0) {
      this.onDropOverflow?.({ ...stack });
    }
  }

  private setupEvents(): void {
    window.addEventListener('pointermove', (e) => {
      if (!this.isOpen) return;
      positionCursorStack(this.cursorEl, e);
    });

    const closeBtn = document.getElementById('inv-close-btn');
    closeBtn?.addEventListener('click', () => {
      this.onRequestClose?.();
    });

    bindTouchSlotModeButton(
      document.getElementById('inv-tap-mode-btn') as HTMLButtonElement | null
    );

    this.craftOutputEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      positionCursorStack(this.cursorEl, e);
      const { shiftKey } = resolveSlotPointerAction(e);
      this.handleCraftOutputClick(shiftKey);
    });
  }

  private renderAll(): void {
    // 1. Crafting input grid
    this.craftGridEl.style.gridTemplateColumns = `repeat(${this.gridSize}, var(--slot-size, 48px))`;
    this.craftGridEl.innerHTML = '';
    for (let i = 0; i < this.craftSlots.length; i++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'inv-slot';
      renderItemStackIntoSlot(
        slotEl,
        this.craftSlots[i],
        this.atlas,
        undefined,
        this.armor.combatEnabled
      );
      slotEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        positionCursorStack(this.cursorEl, e);
        const { button, shiftKey } = resolveSlotPointerAction(e);
        this.handleSlotClick(
          () => this.craftSlots[i],
          (val) => {
            this.craftSlots[i] = val;
          },
          button,
          shiftKey,
          'craft'
        );
      });
      this.craftGridEl.appendChild(slotEl);
    }

    // 2. Crafting output preview
    const matched = matchCraftingGrid(this.craftSlots, this.gridSize);
    renderItemStackIntoSlot(
      this.craftOutputEl,
      matched,
      this.atlas,
      undefined,
      this.armor.combatEnabled
    );
    this.craftOutputEl.classList.toggle('craft-ready', matched !== null);

    // 3. Equipped armor
    this.renderArmorSlots();

    // 4. Main backpack (slots 9..35)
    this.backpackGridEl.innerHTML = '';
    for (let i = HOTBAR_SIZE; i < TOTAL_INVENTORY_SLOTS; i++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'inv-slot';
      renderItemStackIntoSlot(
        slotEl,
        this.inventory.getSlot(i),
        this.atlas,
        undefined,
        this.armor.combatEnabled
      );
      slotEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        positionCursorStack(this.cursorEl, e);
        const { button, shiftKey } = resolveSlotPointerAction(e);
        this.handleSlotClick(
          () => this.inventory.getSlot(i),
          (val) => this.inventory.setSlot(i, val),
          button,
          shiftKey,
          'backpack',
          i
        );
      });
      this.backpackGridEl.appendChild(slotEl);
    }

    // 5. Hotbar row (slots 0..8)
    this.hotbarGridEl.innerHTML = '';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'inv-slot';
      renderItemStackIntoSlot(
        slotEl,
        this.inventory.getSlot(i),
        this.atlas,
        String(i + 1),
        this.armor.combatEnabled
      );
      slotEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        positionCursorStack(this.cursorEl, e);
        const { button, shiftKey } = resolveSlotPointerAction(e);
        this.handleSlotClick(
          () => this.inventory.getSlot(i),
          (val) => this.inventory.setSlot(i, val),
          button,
          shiftKey,
          'hotbar',
          i
        );
      });
      this.hotbarGridEl.appendChild(slotEl);
    }

    // 6. Floating cursor stack
    if (this.cursorStack && this.cursorStack.count > 0) {
      this.cursorEl.classList.remove('hidden');
      renderItemStackIntoSlot(
        this.cursorEl,
        this.cursorStack,
        this.atlas,
        undefined,
        this.armor.combatEnabled
      );
    } else {
      this.cursorEl.classList.add('hidden');
    }

    // 7. Recipe index for the carried stock
    this.renderRecipeIndex();
  }

  /**
   * Lists what the carried stock can craft right now, and what is exactly one ingredient type away.
   * Recipes that need a bigger grid than the one currently open are omitted, and the list is derived
   * from the inventory only — the crafting grid itself is not consulted.
   */
  private renderRecipeIndex(): void {
    if (!this.craftingEnabled) {
      this.recipeIndexEl.classList.add('hidden');
      this.recipeIndexEl.replaceChildren();
      return;
    }

    const index = indexRecipes(countItems(this.inventory.slots), this.gridSize);
    const craftable = index.craftable.slice(0, MAX_CRAFTABLE_LABELS);
    const nearlyCraftable = index.nearlyCraftable.slice(0, MAX_NEARLY_CRAFTABLE_LABELS);

    if (craftable.length === 0 && nearlyCraftable.length === 0) {
      this.recipeIndexEl.classList.add('hidden');
      this.recipeIndexEl.replaceChildren();
      return;
    }

    const sections: HTMLElement[] = [];
    if (craftable.length > 0) {
      sections.push(this.buildRecipeSection('Can craft now', craftable, false));
    }
    if (nearlyCraftable.length > 0) {
      sections.push(this.buildRecipeSection('Almost there', nearlyCraftable, true));
    }

    this.recipeIndexEl.classList.remove('hidden');
    this.recipeIndexEl.replaceChildren(...sections);
  }

  private buildRecipeSection(
    label: string,
    entries: ReadonlyArray<RecipeAvailability>,
    nearly: boolean
  ): HTMLElement {
    const section = document.createElement('div');
    const heading = document.createElement('div');
    heading.className = 'recipe-index-label';
    heading.textContent = label;

    const list = document.createElement('div');
    list.className = 'recipe-list';
    for (const entry of entries) list.appendChild(this.buildRecipeChip(entry, nearly));

    section.append(heading, list);
    return section;
  }

  private buildRecipeChip(entry: RecipeAvailability, nearly: boolean): HTMLElement {
    const label = describeRecipe(entry);
    // Craftable entries are buttons: clicking one lays the recipe out in the grid for you. Nearly
    // craftable ones stay inert text, because they would only ever be a no-op.
    const chip = document.createElement(entry.crafts > 0 ? 'button' : 'span');
    if (chip instanceof HTMLButtonElement) chip.type = 'button';
    chip.className = nearly ? 'recipe-chip nearly' : 'recipe-chip';

    const name = document.createElement('span');
    name.textContent = label.name;

    const detail = document.createElement('small');
    detail.textContent = label.detail;

    // Full requirement list on hover, so the recipe is learnable without guessing.
    chip.title = label.title;
    chip.append(name, detail);

    if (entry.crafts > 0) {
      chip.classList.add('craftable');
      chip.addEventListener('click', () => this.fillGridFromRecipe(entry));
    }
    return chip;
  }

  /**
   * Lays one craft of `entry` out in the grid, taking the ingredients from the inventory.
   *
   * Leftover grid contents go back to the inventory first, and the fill itself is all-or-nothing, so
   * a chip that has since become unaffordable (a change the index has not re-rendered yet) leaves the
   * inventory exactly as it was.
   */
  private fillGridFromRecipe(entry: RecipeAvailability): void {
    if (!this.craftingEnabled || this.cursorStack) return;

    const grid = fillGridFromStock(entry.recipe, this.gridSize, this.inventory.slots);
    if (!grid) return;

    for (let i = 0; i < this.craftSlots.length; i++) {
      const stack = this.craftSlots[i];
      if (stack && stack.count > 0) this.returnOrDrop(stack);
      this.craftSlots[i] = null;
    }
    this.craftSlots = grid;

    this.inventory.notify();
    this.renderAll();
  }

  private renderArmorSlots(): void {
    this.armorGridEl.innerHTML = '';
    if (!this.armor.combatEnabled) {
      const setBonus = this.armor.hasFullChitinSet
        ? 'Chitin still insulates against temperature.'
        : this.armor.hasFullGoldSet
          ? 'Gold still resists cold weather.'
          : 'Armor remains wearable for environmental effects.';
      this.armorBonusEl.textContent = `Combat protection is off. ${setBonus}`;
    } else {
      this.armorBonusEl.textContent = this.armor.hasFullChitinSet
        ? 'Full Chitin set: 45% less Crawler knockback'
        : this.armor.hasFullGoldSet
          ? 'Full Gold set: cold-weather resistance'
          : `${this.armor.armorPoints}/${MAX_ARMOR_POINTS} protection`;
    }
    for (const slot of ARMOR_SLOTS) {
      const wrapper = document.createElement('div');
      wrapper.className = 'armor-slot-wrap';
      const slotEl = document.createElement('div');
      slotEl.className = 'inv-slot';
      const equipped = this.armor.get(slot);
      slotEl.classList.toggle('armor-slot-equipped', equipped !== null);
      renderItemStackIntoSlot(
        slotEl,
        equipped,
        this.atlas,
        undefined,
        this.armor.combatEnabled
      );
      if (!equipped) slotEl.title = `Equip ${slot}`;
      slotEl.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        positionCursorStack(this.cursorEl, event);
        const { button, shiftKey } = resolveSlotPointerAction(event);
        this.handleArmorSlot(slot, button, shiftKey);
      });
      const label = document.createElement('span');
      label.className = 'armor-slot-label';
      label.textContent = slot === 'chestplate' ? 'Chest' : slot;
      wrapper.append(slotEl, label);
      this.armorGridEl.appendChild(wrapper);
    }
  }

  private handleArmorSlot(slot: ArmorSlot, mouseButton: number, shiftKey: boolean): void {
    const target = this.armor.get(slot);
    if (shiftKey && target) {
      const remainder = { ...target };
      this.inventory.addItem(remainder);
      if (remainder.count <= 0) this.armor.set(slot, null, false);
      this.renderAll();
      return;
    }
    if (mouseButton !== 0 && mouseButton !== 2) return;

    if (!this.cursorStack) {
      if (!target) return;
      this.cursorStack = target;
      this.armor.set(slot, null, false);
    } else if (ITEMS[this.cursorStack.id].armorSlot === slot) {
      const incoming = this.cursorStack;
      this.cursorStack = target;
      this.armor.set(slot, incoming);
    }
    this.renderAll();
  }

  private handleSlotClick(
    getTarget: () => ItemStack | null,
    setTarget: (val: ItemStack | null) => void,
    mouseButton: number,
    shiftKey: boolean,
    section: 'craft' | 'backpack' | 'hotbar',
    invIndex?: number
  ): void {
    if (section === 'craft' && !this.craftingEnabled) return;
    const target = getTarget();

    // Shift-click quick-transfer between hotbar <-> backpack or craft -> inventory
    if (shiftKey && target) {
      const armorSlot = ITEMS[target.id].armorSlot;
      if (section !== 'craft' && armorSlot) {
        const displaced = this.armor.quickEquip(target);
        setTarget(displaced ?? null);
      } else if (section === 'craft') {
        const clone = { ...target };
        this.inventory.addItem(clone);
        setTarget(clone.count > 0 ? clone : null);
      } else if (section === 'backpack' && invIndex !== undefined) {
        this.quickMoveRange(invIndex, 0, HOTBAR_SIZE);
      } else if (section === 'hotbar' && invIndex !== undefined) {
        this.quickMoveRange(invIndex, HOTBAR_SIZE, TOTAL_INVENTORY_SLOTS);
      }
      this.renderAll();
      return;
    }

    // Left click: pick up, place all, merge, or swap
    if (mouseButton === 0) {
      if (!this.cursorStack) {
        if (!target) return;
        this.cursorStack = target;
        setTarget(null);
      } else if (!target) {
        setTarget(this.cursorStack);
        this.cursorStack = null;
      } else if (
        target.id === this.cursorStack.id &&
        ITEMS[target.id].maxStack > 1 &&
        target.count < ITEMS[target.id].maxStack
      ) {
        const maxStack = ITEMS[target.id].maxStack;
        const space = maxStack - target.count;
        const move = Math.min(space, this.cursorStack.count);
        target.count += move;
        this.cursorStack.count -= move;
        if (this.cursorStack.count <= 0) this.cursorStack = null;
        setTarget(target);
      } else {
        // Swap
        const prev = target;
        setTarget(this.cursorStack);
        this.cursorStack = prev;
      }
    } else if (mouseButton === 2) {
      // Right click: split half if cursor empty, or place 1 item if holding stack
      if (!this.cursorStack && target) {
        const take = Math.ceil(target.count / 2);
        this.cursorStack = { ...target, count: take };
        target.count -= take;
        setTarget(target.count > 0 ? target : null);
      } else if (this.cursorStack) {
        if (!target) {
          setTarget({
            id: this.cursorStack.id,
            count: 1,
            durability: this.cursorStack.durability,
          });
          this.cursorStack.count -= 1;
          if (this.cursorStack.count <= 0) this.cursorStack = null;
        } else if (
          target.id === this.cursorStack.id &&
          ITEMS[target.id].maxStack > 1 &&
          target.count < ITEMS[target.id].maxStack
        ) {
          target.count += 1;
          this.cursorStack.count -= 1;
          if (this.cursorStack.count <= 0) this.cursorStack = null;
          setTarget(target);
        }
      }
    }

    this.renderAll();
  }

  private handleCraftOutputClick(shiftAll: boolean): void {
    if (!this.craftingEnabled) return;
    const craftOnce = (): boolean => {
      const output = matchCraftingGrid(this.craftSlots, this.gridSize);
      if (!output) return false;
      const def = ITEMS[output.id];

      if (shiftAll) {
        const clone = { ...output };
        this.inventory.addItem(clone);
        if (clone.count > 0) return false; // Inventory couldn't fit output
      } else {
        if (!this.cursorStack) {
          this.cursorStack = { ...output };
        } else if (
          this.cursorStack.id === output.id &&
          def.maxStack > 1 &&
          this.cursorStack.count + output.count <= def.maxStack
        ) {
          this.cursorStack.count += output.count;
        } else {
          return false;
        }
      }

      // Consume 1 ingredient from every occupied crafting cell
      for (let i = 0; i < this.craftSlots.length; i++) {
        const s = this.craftSlots[i];
        if (s) {
          s.count -= 1;
          if (s.count <= 0) this.craftSlots[i] = null;
        }
      }
      this.onCraft?.(output.id);
      return true;
    };

    if (shiftAll) {
      let safety = 64;
      while (safety-- > 0 && craftOnce()) {
        // craft until ingredients run out or inventory fills
      }
    } else {
      craftOnce();
    }

    this.inventory.notify();
    this.renderAll();
  }

  private quickMoveRange(fromIdx: number, destStart: number, destEnd: number): void {
    const stack = this.inventory.getSlot(fromIdx);
    if (!stack) return;
    const def = ITEMS[stack.id];

    // Merge into matching stacks first
    if (def.maxStack > 1) {
      for (let i = destStart; i < destEnd && stack.count > 0; i++) {
        const dest = this.inventory.getSlot(i);
        if (dest && dest.id === stack.id && dest.count < def.maxStack) {
          const move = Math.min(def.maxStack - dest.count, stack.count);
          dest.count += move;
          stack.count -= move;
        }
      }
    }

    // Then empty slots
    for (let i = destStart; i < destEnd && stack.count > 0; i++) {
      if (!this.inventory.getSlot(i)) {
        this.inventory.setSlot(i, { ...stack });
        stack.count = 0;
      }
    }

    this.inventory.setSlot(fromIdx, stack.count > 0 ? stack : null);
  }
}
