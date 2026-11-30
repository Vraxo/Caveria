import { describe, expect, it } from 'vitest';
import {
  countItems,
  describeRecipe,
  indexRecipes,
  missingItemCount,
  recipeFitsGrid,
  recipeIngredients,
} from '../../src/content/recipes/RecipeIndex';
import type { CraftingRecipe } from '../../src/content/recipes/RecipeTypes';
import { createStack } from '../../src/items/Item';
import { ItemId } from '../../src/items/ItemTypes';

function counts(...pairs: Array<[ItemId, number]>): Map<ItemId, number> {
  return new Map(pairs);
}

const PLANKS_2x2: CraftingRecipe = {
  name: 'Crafting Table',
  pattern: [
    [ItemId.OakPlanks, ItemId.OakPlanks],
    [ItemId.OakPlanks, ItemId.OakPlanks],
  ],
  outputId: ItemId.CraftingTable,
  outputCount: 1,
};

const STICKS_1x2: CraftingRecipe = {
  name: 'Sticks',
  pattern: [[ItemId.OakPlanks], [ItemId.OakPlanks]],
  outputId: ItemId.Stick,
  outputCount: 4,
};

const THREE_WIDE: CraftingRecipe = {
  name: 'Three wide',
  pattern: [[ItemId.Stick, ItemId.OakPlanks, ItemId.Stick]],
  outputId: ItemId.WoodenPickaxe,
  outputCount: 1,
};

describe('recipe index', () => {
  it('counts repeated pattern cells and ignores empty ones', () => {
    const ingredients = recipeIngredients(PLANKS_2x2);
    expect(ingredients.get(ItemId.OakPlanks)).toBe(4);
    expect(ingredients.size).toBe(1);

    const gapped: CraftingRecipe = {
      ...THREE_WIDE,
      pattern: [[ItemId.Stick, null, ItemId.Stick]],
    };
    expect(recipeIngredients(gapped).get(ItemId.Stick)).toBe(2);
  });

  it('totals stock across slots and skips empty stacks', () => {
    const totals = countItems([
      createStack(ItemId.OakPlanks, 3),
      null,
      createStack(ItemId.OakPlanks, 2),
      { id: ItemId.Stick, count: 0 },
    ]);
    expect(totals.get(ItemId.OakPlanks)).toBe(5);
    expect(totals.has(ItemId.Stick)).toBe(false);
  });

  it('gates recipes by grid size', () => {
    expect(recipeFitsGrid(STICKS_1x2, 2)).toBe(true);
    expect(recipeFitsGrid(PLANKS_2x2, 2)).toBe(true);
    expect(recipeFitsGrid(THREE_WIDE, 2)).toBe(false);
    expect(recipeFitsGrid(THREE_WIDE, 3)).toBe(true);
  });

  it('offers nothing from an empty inventory', () => {
    const index = indexRecipes(new Map(), 3);
    expect(index.craftable).toEqual([]);
  });

  it('offers the recipes the stock supports, with repeat counts', () => {
    const index = indexRecipes(counts([ItemId.OakPlanks, 9]), 3);
    const table = index.craftable.find((entry) => entry.recipe.outputId === ItemId.CraftingTable);
    const sticks = index.craftable.find((entry) => entry.recipe.outputId === ItemId.Stick);

    expect(table?.crafts).toBe(2); // 4 planks each, 9 available
    expect(sticks?.crafts).toBe(4); // 2 planks each
    expect(table?.missing).toEqual([]);

    // Most repeats first.
    expect(index.craftable[0].crafts).toBeGreaterThanOrEqual(index.craftable.at(-1)!.crafts);
  });

  it('reports what is missing instead of hiding the recipe', () => {
    const index = indexRecipes(counts([ItemId.OakPlanks, 3]), 3);
    const table = index.nearlyCraftable.find(
      (entry) => entry.recipe.outputId === ItemId.CraftingTable
    );

    expect(table).toBeDefined();
    expect(table!.crafts).toBe(0);
    expect(table!.missing).toEqual([
      { itemId: ItemId.OakPlanks, required: 4, available: 3 },
    ]);
    expect(missingItemCount(table!)).toBe(1);
  });

  it('only lists recipes that are exactly one ingredient type short', () => {
    for (const stock of [
      counts() as Map<ItemId, number>,
      counts([ItemId.Stick, 1]),
      counts([ItemId.Stick, 4], [ItemId.Cobblestone, 12]),
    ]) {
      for (const entry of indexRecipes(stock, 3).nearlyCraftable) {
        expect(entry.missing.length).toBe(1);
        expect(entry.crafts).toBe(0);
      }
    }
  });

  it('never lists a recipe in both sections', () => {
    const stock = counts([ItemId.OakPlanks, 8], [ItemId.Stick, 2], [ItemId.Cobblestone, 6]);
    const index = indexRecipes(stock, 3);
    const craftableOutputs = new Set(index.craftable.map((entry) => entry.recipe.outputId));
    for (const entry of index.nearlyCraftable) {
      expect(craftableOutputs.has(entry.recipe.outputId)).toBe(false);
    }
  });

  it('leads a fresh save towards the opening move, not the endgame', () => {
    // Empty hands: the most useful hint is the simplest recipe — one log makes planks.
    const index = indexRecipes(new Map(), 3);
    expect(describeRecipe(index.nearlyCraftable[0]).title).toBe('Oak Planks: 1× Oak Log');
  });

  it('keeps one entry per output item', () => {
    const index = indexRecipes(counts([ItemId.OakLog, 4], [ItemId.SpruceLog, 4]), 3);
    const planks = index.craftable.filter((entry) => entry.recipe.outputId === ItemId.OakPlanks);
    expect(planks.length).toBe(1);
  });

  it('prefers the route that can be repeated more often for a shared output', () => {
    // Oak logs and spruce logs both yield 4 planks; with one log each the tie must still resolve.
    const index = indexRecipes(counts([ItemId.OakLog, 1], [ItemId.SpruceLog, 3]), 3);
    const planks = index.craftable.find((entry) => entry.recipe.outputId === ItemId.OakPlanks);
    expect(planks?.crafts).toBe(3);
  });

  it('does not offer recipes that need a bigger grid', () => {
    const wide = indexRecipes(counts([ItemId.Stick, 8], [ItemId.OakPlanks, 8]), 2);
    expect(wide.craftable.every((entry) => entry.recipe.pattern[0].length <= 2)).toBe(true);

    const table = indexRecipes(counts([ItemId.Stick, 8], [ItemId.OakPlanks, 8]), 3);
    expect(table.craftable.some((entry) => entry.recipe.pattern[0].length === 3)).toBe(true);
  });

  it('uses the real catalog rather than a fixture', () => {
    // Starter kit: 4 torches and 3 berries. Nothing should be craftable from it except by recipes
    // that consume those two items, and no recipe does.
    const starter = countItems([createStack(ItemId.Torch, 4), createStack(ItemId.CaveBerries, 3)]);
    expect(indexRecipes(starter, 2).craftable).toEqual([]);

    // One log opens the whole wood line: planks, then sticks and a table.
    const withLog = countItems([createStack(ItemId.Torch, 4), createStack(ItemId.OakLog, 1)]);
    const index = indexRecipes(withLog, 2);
    expect(index.craftable.map((entry) => entry.recipe.outputId)).toContain(ItemId.OakPlanks);
  });

  it('describes a craftable recipe with its yield and repeat count', () => {
    const index = indexRecipes(counts([ItemId.OakPlanks, 8]), 3);
    const sticks = index.craftable.find((entry) => entry.recipe.outputId === ItemId.Stick);

    expect(describeRecipe(sticks!)).toEqual({
      name: 'Stick',
      detail: '×4 · can make 4',
      title: 'Sticks: 2× Oak Planks · Click to fill the grid',
    });
  });

  it('describes what a nearly-craftable recipe still needs', () => {
    const index = indexRecipes(counts([ItemId.OakPlanks, 3]), 3);
    const table = index.nearlyCraftable.find(
      (entry) => entry.recipe.outputId === ItemId.CraftingTable
    );

    // No click hint: a nearly-craftable chip has nothing to put in the grid.
    expect(describeRecipe(table!)).toEqual({
      name: 'Crafting Table',
      detail: 'need 1× Oak Planks',
      title: 'Crafting Table: 4× Oak Planks',
    });
  });
});
