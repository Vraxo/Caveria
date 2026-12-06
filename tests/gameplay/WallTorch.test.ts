import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { BLOCKS } from '../../src/content/BlockRegistry';
import { wallTorchForNormal, wallTorchNormal } from '../../src/content/WallTorch';
import { rollBlockLoot } from '../../src/content/loot/BlockLoot';
import { ItemId } from '../../src/items/ItemTypes';
import { createDefaultBlockBehaviorRegistries } from '../../src/gameplay/interactions/DefaultBlockBehaviors';
import type { World } from '../../src/world/World';

describe('wall torches', () => {
  it('retain orientation, emit light, drop torches and depend on the attached face', () => {
    const noop = () => {};
    const registry = createDefaultBlockBehaviorRegistries({
      onOpenWorkbench: noop, onOpenFurnace: noop, onOpenChest: noop, onOpenEnchanting: noop,
      onUseBed: noop, onFurnaceBroken: noop, onChestBroken: noop, onBedBroken: noop,
      onFarmBroken: () => false, onDisturbedShroom: noop,
    });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const id = wallTorchForNormal(dx, dz)!;
      expect(wallTorchNormal(id)).toEqual([dx, dz]);
      expect(BLOCKS[id].lightEmission).toBe(14);
      expect(rollBlockLoot(BLOCKS[id].lootTable)[0].id).toBe(ItemId.Torch);
      let attached = true;
      const world = { getBlock: (x: number, y: number, z: number) => {
        if (x === 0 && y === 1 && z === 0) return id;
        if (attached && x === -dx && y === 1 && z === -dz) return BlockId.Stone;
        return BlockId.Air;
      } } as World;
      expect(registry.support.isSupported('wall-torch', world, 0, 1, 0)).toBe(true);
      attached = false;
      expect(registry.support.isSupported('wall-torch', world, 0, 1, 0)).toBe(false);
    }
    expect(wallTorchForNormal(0, 0)).toBeNull();
  });
});
