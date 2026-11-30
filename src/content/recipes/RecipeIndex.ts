import { ITEMS } from '../items/ItemRegistry';
import type { ItemId, ItemStack } from '../../items/ItemTypes';
import { RECIPES } from './CraftingRecipeRegistry';
import type { CraftingRecipe } from './RecipeTypes';

/**
 * "What can I make?" over the crafted-recipe catalog.
 *
 * The catalog is 74 shaped recipes and the crafting UI is a blind grid, so without an index the
 * only way to learn a recipe is to already know it. This module answers the question from item
 * counts alone; it never looks at the crafting grid, so it stays independent of UI state.
 */

export interface MissingIngredient {
  readonly itemId: ItemId;
  readonly required: number;
  readonly available: number;
}

export interface RecipeAvailability {
  readonly recipe: CraftingRecipe;
  /** Ingredients the stock is short of, sorted by item id. Empty when the recipe is craftable. */
  readonly missing: ReadonlyArray<MissingIngredient>;
  /** How many times this recipe could be crafted with the current stock (0 when short). */
  readonly crafts: number;
}

export interface RecipeIndex {
  readonly craftable: ReadonlyArray<RecipeAvailability>;
  /** One or two ingredient types short; the useful half of the index for teaching progression. */
  readonly nearlyCraftable: ReadonlyArray<RecipeAvailability>;
}

/** Ingredient totals for one recipe, counting repeated pattern cells. Empty cells are ignored. */
export function recipeIngredients(recipe: CraftingRecipe): ReadonlyMap<ItemId, number> {
  const totals = new Map<ItemId, number>();
  for (const row of recipe.pattern) {
    for (const cell of row) {
      if (cell === null) continue;
      totals.set(cell, (totals.get(cell) ?? 0) + 1);
    }
  }
  return totals;
}

/** Total stock per item across the given stacks; stacks with no items are skipped. */
export function countItems(stacks: ReadonlyArray<ItemStack | null>): ReadonlyMap<ItemId, number> {
  const totals = new Map<ItemId, number>();
  for (const stack of stacks) {
    if (!stack || stack.count <= 0) continue;
    totals.set(stack.id, (totals.get(stack.id) ?? 0) + stack.count);
  }
  return totals;
}

/** A recipe only fits a grid if its trimmed pattern does. */
export function recipeFitsGrid(recipe: CraftingRecipe, gridSize: 2 | 3): boolean {
  return recipe.pattern.length <= gridSize && recipe.pattern[0].length <= gridSize;
}

function availability(
  recipe: CraftingRecipe,
  counts: ReadonlyMap<ItemId, number>
): RecipeAvailability {
  const ingredients = recipeIngredients(recipe);
  const missing: MissingIngredient[] = [];
  let crafts = Number.POSITIVE_INFINITY;

  for (const [itemId, required] of ingredients) {
    const available = counts.get(itemId) ?? 0;
    if (available < required) {
      missing.push({ itemId, required, available });
      continue;
    }
    crafts = Math.min(crafts, Math.floor(available / required));
  }

  missing.sort((a, b) => a.itemId - b.itemId);
  return { recipe, missing, crafts: missing.length === 0 ? crafts : 0 };
}

/** How many distinct ingredient types the player is short of. */
function missingTypes(entry: RecipeAvailability): number {
  return entry.missing.length;
}

/** Total item count the player is short of, across every missing ingredient. */
export function missingItemCount(entry: RecipeAvailability): number {
  return entry.missing.reduce((total, item) => total + (item.required - item.available), 0);
}

function byName(a: RecipeAvailability, b: RecipeAvailability): number {
  return a.recipe.name.localeCompare(b.recipe.name);
}

/**
 * Keeps one entry per output item. Several recipes share an output (oak and spruce logs both make
 * planks, cave vine and wool both make woven fibre), and listing the same result twice for the same
 * purpose is noise in a discovery UI.
 */
function dedupeByOutput(entries: ReadonlyArray<RecipeAvailability>): RecipeAvailability[] {
  const best = new Map<ItemId, RecipeAvailability>();
  for (const entry of entries) {
    const existing = best.get(entry.recipe.outputId);
    if (!existing) {
      best.set(entry.recipe.outputId, entry);
      continue;
    }
    const better = entry.crafts > existing.crafts
      || (entry.crafts === existing.crafts && missingItemCount(entry) < missingItemCount(existing))
      || (entry.crafts === existing.crafts
        && missingItemCount(entry) === missingItemCount(existing)
        && byName(entry, existing) < 0);
    if (better) best.set(entry.recipe.outputId, entry);
  }
  return [...best.values()];
}

/**
 * Splits every recipe that fits `gridSize` into "craftable now" (most repeats first) and
 * "one or two ingredient types away" (fewest types short, then fewest items short, then by name).
 *
 * "Nearly craftable" is deliberately narrow: exactly one ingredient type short. That keeps the
 * section honest ("one thing away") and, ordered by ingredient count, it puts the opening moves
 * first — a fresh save is told it needs one log, not that it is two shards from a crystal pickaxe.
 * Outputs already in `craftable` are excluded, so a shared output cannot appear in both sections.
 *
 * @param counts item stock, typically from `countItems(inventory.slots)`
 * @param gridSize 2 for hand crafting, 3 at a crafting table
 */
export function indexRecipes(counts: ReadonlyMap<ItemId, number>, gridSize: 2 | 3): RecipeIndex {
  const fitting: RecipeAvailability[] = [];
  for (const recipe of RECIPES) {
    if (!recipeFitsGrid(recipe, gridSize)) continue;
    fitting.push(availability(recipe, counts));
  }

  const craftable = dedupeByOutput(fitting.filter((entry) => entry.crafts > 0))
    .sort((a, b) => b.crafts - a.crafts || byName(a, b));
  const craftableOutputs = new Set(craftable.map((entry) => entry.recipe.outputId));

  const nearlyCraftable = dedupeByOutput(
    fitting.filter((entry) =>
      entry.crafts === 0
      && missingTypes(entry) === 1
      && !craftableOutputs.has(entry.recipe.outputId))
  ).sort((a, b) => recipeIngredients(a.recipe).size - recipeIngredients(b.recipe).size
    || missingItemCount(a) - missingItemCount(b)
    || byName(a, b));

  return { craftable, nearlyCraftable };
}

export interface RecipeLabel {
  /** Output item name. */
  readonly name: string;
  /** Short suffix shown beside the name: yields and repeat count, or what is still needed. */
  readonly detail: string;
  /** Full requirement list, for a tooltip. */
  readonly title: string;
}

/**
 * Player-facing text for one index entry. Kept here rather than in the modal so the strings the
 * inventory shows are covered by tests instead of living behind a DOM.
 */
export function describeRecipe(entry: RecipeAvailability): RecipeLabel {
  const name = ITEMS[entry.recipe.outputId].name;

  const required = new Map<ItemId, number>();
  for (const row of entry.recipe.pattern) {
    for (const cell of row) {
      if (cell === null) continue;
      required.set(cell, (required.get(cell) ?? 0) + 1);
    }
  }
  const requirements = `${entry.recipe.name}: ${[...required]
    .map(([itemId, count]) => `${count}× ${ITEMS[itemId].name}`)
    .join(' + ')}`;
  // Only craftable entries are clickable: the hint would be a lie on a nearly-craftable one.
  const title = entry.crafts > 0 ? `${requirements} · Click to fill the grid` : requirements;

  const detail = entry.missing.length > 0
    ? `need ${entry.missing
      .map((item) => `${item.required - item.available}× ${ITEMS[item.itemId].name}`)
      .join(', ')}`
    : `×${entry.recipe.outputCount} · can make ${entry.crafts}`;

  return { name, detail, title };
}
