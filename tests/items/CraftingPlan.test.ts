import { describe, expect, it } from 'vitest';
import { RECIPES } from '../../src/content/recipes/CraftingRecipeRegistry';
import type { CraftingRecipe } from '../../src/content/recipes/RecipeTypes';
import { matchCraftingGrid } from '../../src/items/Crafting';
import {
  fillGridFromStock,
  gridFromRecipe,
  planRequirements,
  planShortfall,
} from '../../src/items/CraftingPlan';
import { createStack } from '../../src/items/Item';
import { ItemId, type ItemStack } from '../../src/items/ItemTypes';

const TABLE: CraftingRecipe = {
  name: 'Crafting Table',
  pattern: [
    [ItemId.OakPlanks, ItemId.OakPlanks],
    [ItemId.OakPlanks, ItemId.OakPlanks],
  ],
  outputId: ItemId.CraftingTable,
  outputCount: 1,
};

/** A hole in the middle of the pattern, like the Chest or the pickaxes. */
const HOLED: CraftingRecipe = {
  name: 'Holed',
  pattern: [
    [ItemId.Stick, null],
    [null, ItemId.Stick],
  ],
  outputId: ItemId.WoodenPickaxe,
  outputCount: 1,
};

const BED: CraftingRecipe = {
  name: 'Bed',
  pattern: [
    [ItemId.WovenFiber, ItemId.WovenFiber, ItemId.WovenFiber],
    [ItemId.OakPlanks, ItemId.OakPlanks, ItemId.OakPlanks],
  ],
  outputId: ItemId.Bed,
  outputCount: 1,
};

function slots(...stacks: Array<ItemStack | null>): Array<ItemStack | null> {
  return [...stacks, ...new Array(6).fill(null)];
}

/** Cells holding an item, as `[cell, id, count]`, for readable expectations. */
function occupied(grid: ReadonlyArray<ItemStack | null>): Array<[number, ItemId, number]> {
  const cells: Array<[number, ItemId, number]> = [];
  grid.forEach((stack, cell) => {
    if (stack) cells.push([cell, stack.id, stack.count]);
  });
  return cells;
}

describe('gridFromRecipe', () => {
  it('anchors the pattern against the top-left corner of a 3x3 grid', () => {
    const grid = gridFromRecipe(TABLE, 3);

    expect(grid).toHaveLength(9);
    expect(occupied(grid!)).toEqual([
      [0, ItemId.OakPlanks, 1],
      [1, ItemId.OakPlanks, 1],
      [3, ItemId.OakPlanks, 1],
      [4, ItemId.OakPlanks, 1],
    ]);
  });

  it('leaves holes in the pattern empty instead of shifting later cells', () => {
    const grid = gridFromRecipe(HOLED, 2);

    expect(occupied(grid!)).toEqual([
      [0, ItemId.Stick, 1],
      [3, ItemId.Stick, 1],
    ]);
  });

  it('packs a 2x2 recipe into a 2x2 grid without gaps', () => {
    expect(occupied(gridFromRecipe(TABLE, 2)!)).toEqual([
      [0, ItemId.OakPlanks, 1],
      [1, ItemId.OakPlanks, 1],
      [2, ItemId.OakPlanks, 1],
      [3, ItemId.OakPlanks, 1],
    ]);
  });

  it('returns null when the recipe needs a wider grid than the one open', () => {
    expect(gridFromRecipe(BED, 2)).toBeNull();
    expect(gridFromRecipe(TABLE, 3)).not.toBeNull();
  });

  it('gives every cell one item, so one craft consumes one per cell', () => {
    for (const stack of gridFromRecipe(TABLE, 3)!) {
      if (stack) expect(stack.count).toBe(1);
    }
  });
});

describe('planRequirements', () => {
  it('totals repeated ingredients across the pattern', () => {
    const requirements = planRequirements(gridFromRecipe(BED, 3)!);

    expect(requirements.get(ItemId.WovenFiber)).toBe(3);
    expect(requirements.get(ItemId.OakPlanks)).toBe(3);
    expect(requirements.size).toBe(2);
  });

  it('ignores empty cells', () => {
    expect(planRequirements(gridFromRecipe(HOLED, 2)!).size).toBe(1);
  });
});

describe('planShortfall', () => {
  it('is empty when the stock covers the plan', () => {
    const grid = gridFromRecipe(TABLE, 2)!;

    expect(planShortfall(grid, slots(createStack(ItemId.OakPlanks, 4)))).toEqual([]);
  });

  it('reports the exact deficit per ingredient, sorted by item id', () => {
    const grid = gridFromRecipe(BED, 3)!;
    const stock = slots(createStack(ItemId.OakPlanks, 1), createStack(ItemId.WovenFiber, 2));

    const missing = planShortfall(grid, stock);

    expect(missing.map((entry) => [entry.itemId, entry.required, entry.available])).toEqual([
      [ItemId.OakPlanks, 3, 1],
      [ItemId.WovenFiber, 3, 2],
    ]);
  });

  it('sums several stacks of the same item', () => {
    const grid = gridFromRecipe(TABLE, 2)!;
    const stock = slots(createStack(ItemId.OakPlanks, 3), createStack(ItemId.OakPlanks, 1));

    expect(planShortfall(grid, stock)).toEqual([]);
  });

  it('ignores empty and zero-count stacks', () => {
    const grid = gridFromRecipe(TABLE, 2)!;
    const stock = slots(null, createStack(ItemId.OakPlanks, 0));

    expect(planShortfall(grid, stock)).toHaveLength(1);
  });
});

describe('fillGridFromStock', () => {
  it('returns the grid and takes the ingredients from the stock', () => {
    const stock = slots(createStack(ItemId.OakPlanks, 10), createStack(ItemId.Stone, 5));

    const grid = fillGridFromStock(TABLE, 2, stock);

    expect(occupied(grid!)).toHaveLength(4);
    expect(stock[0]?.count).toBe(6);
    expect(stock[1]?.count).toBe(5);
  });

  it('clears slots it empties and leaves unrelated stacks alone', () => {
    const stock = slots(createStack(ItemId.OakPlanks, 4), createStack(ItemId.Stone, 5));

    fillGridFromStock(TABLE, 2, stock);

    expect(stock[0]).toBeNull();
    expect(stock[1]).toEqual({ id: ItemId.Stone, count: 5 });
  });

  it('draws from several stacks of the same item, earliest slot first', () => {
    const stock = slots(
      createStack(ItemId.OakPlanks, 1),
      createStack(ItemId.Stone, 2),
      createStack(ItemId.OakPlanks, 3)
    );

    fillGridFromStock(TABLE, 2, stock);

    expect(stock[0]).toBeNull();
    expect(stock[1]?.count).toBe(2);
    expect(stock[2]).toBeNull();
  });

  it('is all-or-nothing: a short ingredient leaves the stock untouched', () => {
    const stock = slots(createStack(ItemId.OakPlanks, 4), createStack(ItemId.WovenFiber, 1));
    const before = stock.map((stack) => (stack ? { ...stack } : null));

    expect(fillGridFromStock(BED, 3, stock)).toBeNull();
    expect(stock).toEqual(before);
  });

  it('does not take the ingredients it has when the recipe is unaffordable', () => {
    // Planks alone cover half the bed, so a naive implementation would leave 2 planks in the grid.
    const stock = slots(createStack(ItemId.OakPlanks, 3));

    expect(fillGridFromStock(BED, 3, stock)).toBeNull();
    expect(occupied(stock)).toEqual([[0, ItemId.OakPlanks, 3]]);
  });

  it('returns null for a recipe that does not fit the open grid', () => {
    const stock = slots(createStack(ItemId.WovenFiber, 3), createStack(ItemId.OakPlanks, 3));

    expect(fillGridFromStock(BED, 2, stock)).toBeNull();
    expect(stock[0]?.count).toBe(3);
  });

  it('works from a completely empty stock', () => {
    expect(fillGridFromStock(TABLE, 2, slots())).toBeNull();
  });
});

describe('filled grids against the real recipe catalog', () => {
  it('crafts the recipe it came from for every recipe that fits the grid', () => {
    let checked = 0;

    for (const recipe of RECIPES) {
      for (const gridSize of [2, 3] as const) {
        const stock = slots();
        for (const row of recipe.pattern) {
          for (const cell of row) {
            if (cell === null) continue;
            stock.push(createStack(cell, 1));
          }
        }

        const fits = recipe.pattern.length <= gridSize && recipe.pattern[0].length <= gridSize;
        const grid = fillGridFromStock(recipe, gridSize, stock);
        expect(grid === null, `${recipe.name} at ${gridSize}x${gridSize}`).toBe(!fits);
        if (!grid) continue;

        const output = matchCraftingGrid(grid, gridSize);
        expect(output?.id, `${recipe.name} at ${gridSize}x${gridSize}`).toBe(recipe.outputId);
        expect(output?.count, `${recipe.name} at ${gridSize}x${gridSize}`).toBe(recipe.outputCount);
        checked++;
      }
    }

    expect(checked).toBeGreaterThan(0);
  });
});
