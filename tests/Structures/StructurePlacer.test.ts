import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { StructurePlacer } from '../../src/Structures/StructurePlacer';
import { SEA_LEVEL, Chunk } from '../../src/world/Chunk';
import { TerrainGen } from '../../src/world/TerrainGen';

/** Flat, dry, gentle ground so candidate sites only depend on the seed rolls. */
const FLAT_GROUND = 50;

interface FoundStructure {
  seed: number;
  cx: number;
  cz: number;
  chests: Array<[number, number, number]>;
}

function collectChests(placer: StructurePlacer, chunk: Chunk): Array<[number, number, number]> {
  placer.stampChunk(chunk);
  const baseX = chunk.cx * 16;
  const baseZ = chunk.cz * 16;
  const chests: Array<[number, number, number]> = [];
  for (let y = 0; y < 128; y++) {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        if (chunk.get(lx, y, lz) === BlockId.Chest) {
          chests.push([baseX + lx, y, baseZ + lz]);
        }
      }
    }
  }
  return chests;
}

/**
 * Structures sit at uniform positions within their 256-block cell, so the search walks the
 * chunks covering the origin cell instead of assuming a site lands in chunk (0, 0).
 */
function seedWithStructureOnFlatGround(): FoundStructure {
  for (let seed = 1; seed <= 400; seed++) {
    const placer = new StructurePlacer(seed, () => FLAT_GROUND);
    for (let cz = 0; cz < 16; cz++) {
      for (let cx = 0; cx < 16; cx++) {
        const chests = collectChests(placer, new Chunk(cx, cz));
        if (chests.length > 0) return { seed, cx, cz, chests };
      }
    }
  }
  throw new Error('no structure found on flat ground across 400 seeds');
}

/** Same search, but against real terrain so site eligibility rules actually apply. */
function seedWithStructureInRealTerrain(): FoundStructure {
  for (let seed = 1; seed <= 600; seed++) {
    const generator = new TerrainGen(seed);
    const placer = new StructurePlacer(seed, (x, z) => generator.getSurfaceHeight(x, z));
    for (let cz = -16; cz < 16; cz++) {
      for (let cx = -16; cx < 16; cx++) {
        const chests = collectChests(placer, new Chunk(cx, cz));
        if (chests.length > 0) return { seed, cx, cz, chests };
      }
    }
  }
  throw new Error('no structure found in real terrain across 600 seeds');
}

describe('StructurePlacer', () => {
  it('stamps the same structures regardless of chunk generation order', () => {
    const { seed, cx, cz } = seedWithStructureOnFlatGround();
    const alone = new StructurePlacer(seed, () => FLAT_GROUND);
    const aloneData = collectChests(alone, new Chunk(cx, cz));

    const interleaved = new StructurePlacer(seed, () => FLAT_GROUND);
    collectChests(interleaved, new Chunk(cx + 1, cz));
    collectChests(interleaved, new Chunk(cx, cz + 1));
    collectChests(interleaved, new Chunk(cx - 1, cz - 1));
    const afterNeighbors = collectChests(interleaved, new Chunk(cx, cz));

    expect(aloneData.length).toBeGreaterThan(0);
    expect(afterNeighbors).toEqual(aloneData);
  });

  it('agrees with isStructureChest for every cache it stamps', () => {
    const { seed, chests } = seedWithStructureOnFlatGround();
    const placer = new StructurePlacer(seed, () => FLAT_GROUND);
    for (const [x, y, z] of chests) {
      expect(placer.isStructureChest(x, y, z)).toBe(true);
      // Ruin caches sit just above flat ground (50); vault caches stay deep underground.
      expect(placer.structureKindAt(x, y, z)).toBe(y > 40 ? 'ruin' : 'vault');
    }
    expect(placer.isStructureChest(0, FLAT_GROUND + 1, 0)).toBe(false);
    expect(placer.structureKindAt(1_000_000, 50, 1_000_000)).toBeNull();
  });

  it('stamps nothing on flooded or fully submerged sites', () => {
    const flooded = new StructurePlacer(7, () => SEA_LEVEL);
    const chunk = new Chunk(0, 0);
    expect(collectChests(flooded, chunk)).toEqual([]);
  });

  it('produces identical chunk data for the same seed through TerrainGen', () => {
    const { seed, cx, cz, chests } = seedWithStructureInRealTerrain();
    const [chestX, chestY, chestZ] = chests[0];

    const first = new TerrainGen(seed);
    first.attachStructures(new StructurePlacer(seed, (x, z) => first.getSurfaceHeight(x, z)));
    const chunkA = new Chunk(cx, cz);
    first.populateChunk(chunkA);

    const second = new TerrainGen(seed);
    second.attachStructures(new StructurePlacer(seed, (x, z) => second.getSurfaceHeight(x, z)));
    const chunkB = new Chunk(cx, cz);
    second.populateChunk(chunkB);

    expect(chunkA.data).toEqual(chunkB.data);
    expect(chunkA.get(chestX - cx * 16, chestY, chestZ - cz * 16)).toBe(BlockId.Chest);
  });

  it('generates no caches when no placer is attached', () => {
    const { seed, cx, cz, chests } = seedWithStructureInRealTerrain();
    const [chestX, chestY, chestZ] = chests[0];

    const generator = new TerrainGen(seed);
    const chunk = new Chunk(cx, cz);
    generator.populateChunk(chunk);

    expect(chunk.get(chestX - cx * 16, chestY, chestZ - cz * 16)).not.toBe(BlockId.Chest);
  });
});

describe('revealedSitesNear (minimap structure icons)', () => {
  /** Site center for whichever structure owns the found cache, in its cell. */
  function foundSite(): {
    placer: StructurePlacer;
    cx: number;
    cz: number;
    kind: 'ruin' | 'vault';
    site: { x: number; z: number };
  } {
    const { seed, cx, cz, chests } = seedWithStructureOnFlatGround();
    const placer = new StructurePlacer(seed, () => FLAT_GROUND);
    const [chestX, chestY] = chests[0];
    const cellX = Math.floor(chestX / 256);
    const cellZ = Math.floor(chests[0][2] / 256);
    const kind = chestY > 40 ? ('ruin' as const) : ('vault' as const);
    const site = kind === 'ruin'
      ? placer.surfaceRuinSite(cellX, cellZ)
      : placer.vaultSite(cellX, cellZ);
    if (!site) throw new Error('layout vanished for a stamped cache');
    return { placer, cx, cz, kind, site: { x: site.x, z: site.z } };
  }

  const hasSite = (
    sites: ReadonlyArray<{ x: number; z: number; kind: string }>,
    site: { x: number; z: number },
    kind: string
  ) => sites.some((entry) => entry.x === site.x && entry.z === site.z && entry.kind === kind);

  it('keeps a seeded layout hidden until its own chunk is stamped', () => {
    const { placer, cx, cz, kind, site } = foundSite();

    // The layout derives from the seed alone, but nothing is revealed yet.
    expect(placer.revealedSitesNear(site.x, site.z, 40)).toEqual([]);

    // A distant chunk does not reveal the site.
    placer.stampChunk(new Chunk(cx + 8, cz + 8));
    expect(hasSite(placer.revealedSitesNear(site.x, site.z, 40), site, kind)).toBe(false);

    // The chunk holding the cache overlaps the footprint -> revealed.
    placer.stampChunk(new Chunk(cx, cz));
    const sites = placer.revealedSitesNear(site.x, site.z, 40);
    expect(hasSite(sites, site, kind)).toBe(true);
  });

  it('respects the query radius around the requested point', () => {
    const { placer, cx, cz, kind, site } = foundSite();
    placer.stampChunk(new Chunk(cx, cz));

    expect(
      hasSite(placer.revealedSitesNear(site.x + 41, site.z, 40), site, kind)
    ).toBe(false);
    expect(
      hasSite(placer.revealedSitesNear(site.x + 40, site.z, 40), site, kind)
    ).toBe(true);
  });

  it('returns sites with the same centers as the layout accessors', () => {
    const { placer, cx, cz, kind, site } = foundSite();
    placer.stampChunk(new Chunk(cx, cz));

    const sites = placer.revealedSitesNear(site.x, site.z, 40);
    const match = sites.find((entry) => entry.kind === kind && entry.x === site.x);
    expect(match).toEqual({ x: site.x, z: site.z, kind });
  });
});
