import type { ItemStack } from '../items/ItemTypes';

/**
 * Removes every non-empty stack from `slots`, mutating the array in place, and
 * returns the taken stacks as fresh copies (the caller owns them). This is the
 * shared drain used by the keep-inventory mechanic when it is switched off, so
 * death spills exactly what the player was carrying.
 */
export function drainStacks(slots: Array<ItemStack | null>): ItemStack[] {
  const taken: ItemStack[] = [];
  for (let index = 0; index < slots.length; index += 1) {
    const stack = slots[index];
    if (stack && stack.count > 0) {
      taken.push({ ...stack });
      slots[index] = null;
    }
  }
  return taken;
}
