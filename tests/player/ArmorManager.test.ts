import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemId, createStack } from '../../src/items/Item';
import { ArmorManager } from '../../src/player/ArmorManager';

function makeElement() {
  const classes = new Set<string>();
  const children: unknown[] = [];
  return {
    classList: {
      add: (...names: string[]) => names.forEach((name) => classes.add(name)),
      remove: (...names: string[]) => names.forEach((name) => classes.delete(name)),
      contains: (name: string) => classes.has(name),
      toggle: (name: string, force?: boolean) => {
        const enabled = force ?? !classes.has(name);
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      },
    },
    replaceChildren: () => children.splice(0),
    append: (element: unknown) => children.push(element),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ArmorManager optional combat protection', () => {
  it('keeps armor wearable for environmental bonuses without mitigation or wear', () => {
    const hud = makeElement();
    vi.stubGlobal('document', { getElementById: () => hud, createElement: () => makeElement() });
    const armor = new ArmorManager({
      helmet: createStack(ItemId.ChitinHelmet),
      chestplate: createStack(ItemId.ChitinChestplate),
      leggings: createStack(ItemId.ChitinLeggings),
      boots: createStack(ItemId.ChitinBoots),
    }, vi.fn(), vi.fn(), false);

    expect(armor.combatEnabled).toBe(false);
    expect(armor.hasFullChitinSet).toBe(true);
    expect(armor.armorPoints).toBe(10);
    expect(armor.knockbackMultiplier).toBe(1);
    expect(armor.mitigate(8, 'mob')).toBe(8);
    expect(armor.mitigate(8, 'fall')).toBe(8);
    expect(armor.snapshot().helmet?.durability).toBe(90);
    expect(armor.snapshot().chestplate?.durability).toBe(130);
    expect(hud.classList.contains('hidden')).toBe(true);
  });
});
