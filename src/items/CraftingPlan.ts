import type { MissingIngredient } from '../content/recipes/RecipeIndex';
import { recipeFitsGrid } from '../content/recipes/RecipeIndex';
import type { CraftingRecipe } from '../content/recipes/RecipeTypes';
import { ItemStack, createStack } from './Item';
import type { ItemId } from './ItemTypes';

/**
 * One craft's worth of a shaped recipe, laid out on a `gridSize x gridSize` grid and taken from a
 * stock of stacks.
 *
 * The crafting UI is a blind grid: a recipe has to be arranged by hand, cell by cell, and the
 * inventory cannot tell the player which cell each ingredient belongs in. This module produces
 * the arrangement the player would otherwise have to guess, and takes the ingredients out of the
 * stock, so a click can fill the grid.
 *
 * Both functions here are pure over plain arrays, which keeps the arrangement testable without a
 * DOM. `fillGridFromStock` mutates the slots it is given, the same way the modal's own slot code
 * does; it never mutates anything when the stock is short.
 */

export type CraftingGrid = Array<ItemStack | null>;

/**
 * Grid contents for one craft: pattern cell `(r, c)` lands at `r * gridSize + c`, so the recipe sits
 * against the top-left corner, which is where `matchCraftingGrid` trims from. Returns null when the
 * recipe needs a bigger grid than the one open.
 */
export function gridFromRecipe(recipe: CraftingRecipe, gridSize: 2 | 3): CraftingGrid | null {
  if (!recipeFitsGrid(recipe, gridSize)) return null;

  const grid: CraftingGrid = new Array(gridSize * gridSize).fill(null);
  for (let row = 0; row < recipe.pattern.length; row++) {
    for (let column = 0; column < recipe.pattern[row].length; column++) {
      const itemId = recipe.pattern[row][column];
      if (itemId === null) continue;
      grid[row * gridSize + column] = createStack(itemId, 1);
    }
  }
  return grid;
}

/** Item totals for a planned grid, counting every occupied cell. */
export function planRequirements(grid: ReadonlyArray<ItemStack | null>): ReadonlyMap<ItemId, number> {
  const totals = new Map<ItemId, number>();
  for (const stack of grid) {
    if (!stack || stack.count <= 0) continue;
    totals.set(stack.id, (totals.get(stack.id) ?? 0) + stack.count);
  }
  return totals;
}

/**
 * Ingredients of `grid` the stock cannot cover, sorted by item id. Empty when the plan is affordable,
 * which is the precondition for honouring a click: a partially filled grid would look like the
 * player's own arrangement and silently block crafting.
 */
export function planShortfall(
  grid: ReadonlyArray<ItemStack | null>,
  slots: ReadonlyArray<ItemStack | null>
): MissingIngredient[] {
  const available = new Map<ItemId, number>();
  for (const stack of slots) {
    if (!stack || stack.count <= 0) continue;
    available.set(stack.id, (available.get(stack.id) ?? 0) + stack.count);
  }

  const missing: MissingIngredient[] = [];
  for (const [itemId, required] of planRequirements(grid)) {
    const stock = available.get(itemId) ?? 0;
    if (stock < required) missing.push({ itemId, required, available: stock });
  }
  missing.sort((a, b) => a.itemId - b.itemId);
  return missing;
}

/**
 * Builds the grid for one craft of `recipe` and takes the ingredients out of `slots`.
 *
 * All-or-nothing: when the stock cannot cover the recipe this returns null and leaves every slot
 * untouched, so a click on a recipe the player cannot afford is a no-op rather than half a
 * transaction. Ingredients are drawn from the earliest slots first, and slots emptied by the draw
 * are cleared.
 */
export function fillGridFromStock(
  recipe: CraftingRecipe,
  gridSize: 2 | 3,
  slots: Array<ItemStack | null>
): CraftingGrid | null {
  const grid = gridFromRecipe(recipe, gridSize);
  if (!grid) return null;
  if (planShortfall(grid, slots).length > 0) return null;

  for (const wanted of grid) {
    if (!wanted) continue;
    let remaining = wanted.count;
    for (let index = 0; index < slots.length && remaining > 0; index++) {
      const stack = slots[index];
      if (!stack || stack.id !== wanted.id || stack.count <= 0) continue;

      const taken = Math.min(stack.count, remaining);
      stack.count -= taken;
      remaining -= taken;
      if (stack.count <= 0) slots[index] = null;
    }
  }

  return grid;
}
