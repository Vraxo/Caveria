import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { ItemId } from '../../src/items/ItemTypes';
import { StructurePlacer } from '../../src/Structures/StructurePlacer';
import {
  BURIED_VAULT_LOOT,
  StructureLootSource,
  SURFACE_RUIN_LOOT,
  validateStructureLootTables,
} from '../../src/Structures/StructureLoot';
import { Chunk } from '../../src/world/Chunk';

const FLAT_GROUND = 50;
/** On flat ground (50) ruin caches sit at y=51; vault caches stay at y<=36. */
const RUIN_CHEST_Y = FLAT_GROUND + 1;

function seedWithRuinChest(): { seed: number; x: number; y: number; z: number } {
  // Structures sit at uniform positions within their cell: walk the origin cell's chunks.
  for (let seed = 1; seed <= 400; seed++) {
    const placer = new StructurePlacer(seed, () => FLAT_GROUND);
    for (let cz = 0; cz < 16; cz++) {
      for (let cx = 0; cx < 16; cx++) {
        const chunk = new Chunk(cx, cz);
        placer.stampChunk(chunk);
        for (let lz = 0; lz < 16; lz++) {
          for (let lx = 0; lx < 16; lx++) {
            if (chunk.get(lx, RUIN_CHEST_Y, lz) === BlockId.Chest) {
              return { seed, x: cx * 16 + lx, y: RUIN_CHEST_Y, z: cz * 16 + lz };
            }
          }
        }
      }
    }
  }
  throw new Error('no ruin cache found across 400 seeds');
}

describe('StructureLoot', () => {
  it('validates both cache tables against the item catalog', () => {
    expect(() => validateStructureLootTables()).not.toThrow();
    expect(SURFACE_RUIN_LOOT.length).toBeGreaterThan(0);
    expect(BURIED_VAULT_LOOT.length).toBeGreaterThan(0);
  });

  it('rolls deterministic, well-formed stacks for a cache position', () => {
    const { seed, x, y, z } = seedWithRuinChest();
    const placer = new StructurePlacer(seed, () => FLAT_GROUND);
    const source = new StructureLootSource(placer, seed);

    expect(source.isStructureChest(x, y, z)).toBe(true);
    const first = source.rollStructureLoot(x, y, z);
    const second = source.rollStructureLoot(x, y, z);
    expect(first.length).toBeGreaterThan(0);
    expect(first).toEqual(second);
    for (const stack of first) {
      expect(Object.values(ItemId)).toContain(stack.id);
      expect(stack.count).toBeGreaterThanOrEqual(1);
    }
  });

  it('returns no loot for positions that are not structure caches', () => {
    const placer = new StructurePlacer(3, () => FLAT_GROUND);
    const source = new StructureLootSource(placer, 3);
    expect(source.isStructureChest(0, FLAT_GROUND + 1, 0)).toBe(false);
    expect(source.rollStructureLoot(0, FLAT_GROUND + 1, 0)).toEqual([]);
  });
});
