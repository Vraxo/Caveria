import { BlockId } from '../content/BlockId';
import { CHUNK_HEIGHT, CHUNK_SIZE, SEA_LEVEL, type Chunk } from '../world/Chunk';

/**
 * Deterministic, order-independent placement of two theme-neutral structure kinds:
 *
 * - **Surface ruins**: a small flattened foundation with a broken wall ring and a one-time
 *   loot cache, stamped only on dry, gently sloping land.
 * - **Buried vaults**: a sealed 7x7 room carved below the surface with one-time loot caches.
 *
 * Layouts derive purely from `(seed, cell)`, so any chunk — synchronous or worker-generated,
 * generated in any order — stamps the same blocks for the structures whose footprint overlaps it.
 * The same layouts back {@link StructurePlacer.isStructureChest}, which lets `ChestManager`
 * materialize cache contents without worldgen-time coordination.
 *
 * This module is loaded only for worlds with the `structures` mechanic enabled.
 */

/** Structures are laid out on a fixed grid; each cell rolls its own candidates independently. */
export const STRUCTURE_CELL_SIZE = 256;

const SURFACE_RUIN_SALT = 0x51a71;
const BURIED_VAULT_SALT = 0x7a011;

const SURFACE_RUIN_CHANCE = 0.3;
const BURIED_VAULT_CHANCE = 0.22;

const RUIN_MIN_SIZE = 7;
const RUIN_MAX_SIZE = 9;
const RUIN_SIZE_CHANCE = 0.5;
/** Ruins must sit this far inside their cell so a footprint never crosses a cell border. */
const RUIN_CELL_MARGIN = 8;
/** Maximum column height deviation from the ruin floor before the site is skipped. */
const RUIN_MAX_SLOPE = 4;

const VAULT_SIZE = 7;
const VAULT_CELL_MARGIN = 12;
const VAULT_MIN_Y = 16;
const VAULT_MAX_Y = 35;
/** Floor, two air layers, ceiling: the roof must sit at least one block below ground. */
const VAULT_HEIGHT = 4;

const CHEST_CHANCE_SECOND = 0.4;

interface StructureFootprint {
  /** Minimum corner world X/Z of the footprint. */
  originX: number;
  originZ: number;
  size: number;
}

interface RuinLayout extends StructureFootprint {
  kind: 'ruin';
  floorY: number;
  chests: ReadonlyArray<readonly [number, number, number]>;
}

interface VaultLayout extends StructureFootprint {
  kind: 'vault';
  baseY: number;
  chests: ReadonlyArray<readonly [number, number, number]>;
}

type StructureLayout = RuinLayout | VaultLayout;

export type StructureKind = StructureLayout['kind'];

/** Integer hash matching `SeededNoise.coordRandom2D`, with an explicit world-seed salt. */
function hash2D(x: number, z: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class StructurePlacer {
  private readonly worldSalt: number;
  /** Chunks stamped this session; sites reveal to the minimap only once theirs exist. */
  private readonly stampedChunks = new Set<string>();

  constructor(
    seed: number,
    private readonly getSurfaceHeight: (wx: number, wz: number) => number
  ) {
    this.worldSalt = seed | 0;
  }

  /**
   * Stamps every structure whose footprint overlaps this chunk. Safe to call in any chunk
   * order: layouts depend only on the cell coordinates and surface-height noise.
   */
  public stampChunk(chunk: Chunk): void {
    this.stampedChunks.add(`${chunk.cx},${chunk.cz}`);
    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;
    const reach = RUIN_CELL_MARGIN;
    const minCellX = Math.floor((baseX - reach) / STRUCTURE_CELL_SIZE);
    const maxCellX = Math.floor((baseX + CHUNK_SIZE + reach) / STRUCTURE_CELL_SIZE);
    const minCellZ = Math.floor((baseZ - reach) / STRUCTURE_CELL_SIZE);
    const maxCellZ = Math.floor((baseZ + CHUNK_SIZE + reach) / STRUCTURE_CELL_SIZE);

    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        const ruin = this.ruinLayout(cellX, cellZ);
        if (ruin) this.stampRuin(chunk, baseX, baseZ, ruin);
        const vault = this.vaultLayout(cellX, cellZ);
        if (vault) this.stampVault(chunk, baseX, baseZ, vault);
      }
    }
  }

  /** True when `(x, y, z)` is one of this world's deterministic structure cache positions. */
  public isStructureChest(x: number, y: number, z: number): boolean {
    return this.structureKindAt(x, y, z) !== null;
  }

  /**
   * Footprint center of the surface ruin in this grid cell, or null when the
   * cell has none. Settlement spawning (the wanderer NPC) uses this to anchor
   * placement to generated structure sites.
   */
  public surfaceRuinSite(cellX: number, cellZ: number): { x: number; z: number } | null {
    const layout = this.ruinLayout(cellX, cellZ);
    if (!layout) return null;
    return {
      x: layout.originX + (layout.size >> 1),
      z: layout.originZ + (layout.size >> 1),
    };
  }

  /**
   * Interior center of the buried vault in this grid cell, or null when the
   * cell has none. Boss-encounter spawning anchors to these sealed rooms.
   */
  public vaultSite(cellX: number, cellZ: number): { x: number; y: number; z: number } | null {
    const layout = this.vaultLayout(cellX, cellZ);
    if (!layout) return null;
    return {
      x: layout.originX + (layout.size >> 1),
      y: layout.baseY + 1,
      z: layout.originZ + (layout.size >> 1),
    };
  }

  /**
   * Revealed structure sites whose footprint overlaps at least one generated
   * chunk, within `radius` blocks (Chebyshev) of `(x, z)`. Backs the minimap's
   * structure icons: layouts derive from the seed alone, but icons stay hidden
   * until the world has stamped the site, so the map never marks blocks that
   * do not exist yet.
   */
  public revealedSitesNear(
    x: number,
    z: number,
    radius: number
  ): Array<{ x: number; z: number; kind: StructureKind }> {
    const minCellX = Math.floor((x - radius) / STRUCTURE_CELL_SIZE);
    const maxCellX = Math.floor((x + radius) / STRUCTURE_CELL_SIZE);
    const minCellZ = Math.floor((z - radius) / STRUCTURE_CELL_SIZE);
    const maxCellZ = Math.floor((z + radius) / STRUCTURE_CELL_SIZE);
    const sites: Array<{ x: number; z: number; kind: StructureKind }> = [];
    const push = (layout: StructureFootprint, kind: StructureKind): void => {
      if (!this.footprintStamped(layout)) return;
      const siteX = layout.originX + (layout.size >> 1);
      const siteZ = layout.originZ + (layout.size >> 1);
      if (Math.abs(siteX - x) > radius || Math.abs(siteZ - z) > radius) return;
      sites.push({ x: siteX, z: siteZ, kind });
    };
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        const ruin = this.ruinLayout(cellX, cellZ);
        if (ruin) push(ruin, 'ruin');
        const vault = this.vaultLayout(cellX, cellZ);
        if (vault) push(vault, 'vault');
      }
    }
    return sites;
  }

  /** True when any chunk overlapping the footprint has been generated. */
  private footprintStamped(layout: StructureFootprint): boolean {
    const minCx = Math.floor(layout.originX / CHUNK_SIZE);
    const maxCx = Math.floor((layout.originX + layout.size - 1) / CHUNK_SIZE);
    const minCz = Math.floor(layout.originZ / CHUNK_SIZE);
    const maxCz = Math.floor((layout.originZ + layout.size - 1) / CHUNK_SIZE);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (this.stampedChunks.has(`${cx},${cz}`)) return true;
      }
    }
    return false;
  }

  /** Which structure owns the cache at `(x, y, z)`, or `null` when none does. */
  public structureKindAt(x: number, y: number, z: number): StructureKind | null {
    const cellX = Math.floor(x / STRUCTURE_CELL_SIZE);
    const cellZ = Math.floor(z / STRUCTURE_CELL_SIZE);
    const layouts: Array<StructureLayout | null> = [
      this.ruinLayout(cellX, cellZ),
      this.vaultLayout(cellX, cellZ),
    ];
    for (const layout of layouts) {
      if (!layout) continue;
      for (const [chestX, chestY, chestZ] of layout.chests) {
        if (chestX === x && chestY === y && chestZ === z) return layout.kind;
      }
    }
    return null;
  }

  private rand(x: number, z: number, salt: number): number {
    return hash2D(x, z, this.worldSalt ^ salt);
  }

  private ruinLayout(cellX: number, cellZ: number): RuinLayout | null {
    if (this.rand(cellX, cellZ, SURFACE_RUIN_SALT) >= SURFACE_RUIN_CHANCE) return null;

    const size = this.rand(cellX, cellZ, SURFACE_RUIN_SALT + 1) < RUIN_SIZE_CHANCE
      ? RUIN_MIN_SIZE
      : RUIN_MAX_SIZE;
    const span = STRUCTURE_CELL_SIZE - RUIN_CELL_MARGIN * 2 - size;
    const originX = cellX * STRUCTURE_CELL_SIZE
      + RUIN_CELL_MARGIN
      + Math.floor(this.rand(cellX, cellZ, SURFACE_RUIN_SALT + 2) * (span + 1));
    const originZ = cellZ * STRUCTURE_CELL_SIZE
      + RUIN_CELL_MARGIN
      + Math.floor(this.rand(cellX, cellZ, SURFACE_RUIN_SALT + 3) * (span + 1));

    // The floor follows the footprint center; dry land and gentle slopes only.
    const floorY = this.getSurfaceHeight(
      originX + (size >> 1),
      originZ + (size >> 1)
    );
    if (floorY <= SEA_LEVEL + 3 || floorY >= CHUNK_HEIGHT - 12) return null;
    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        const height = this.getSurfaceHeight(originX + dx, originZ + dz);
        if (height <= SEA_LEVEL + 1) return null;
        if (Math.abs(height - floorY) > RUIN_MAX_SLOPE) return null;
      }
    }

    const chests = this.rollChests(cellX, cellZ, SURFACE_RUIN_SALT + 4, originX, originZ, size, floorY + 1);
    return { kind: 'ruin', originX, originZ, size, floorY, chests };
  }

  private vaultLayout(cellX: number, cellZ: number): VaultLayout | null {
    if (this.rand(cellX, cellZ, BURIED_VAULT_SALT) >= BURIED_VAULT_CHANCE) return null;

    const size = VAULT_SIZE;
    const span = STRUCTURE_CELL_SIZE - VAULT_CELL_MARGIN * 2 - size;
    const originX = cellX * STRUCTURE_CELL_SIZE
      + VAULT_CELL_MARGIN
      + Math.floor(this.rand(cellX, cellZ, BURIED_VAULT_SALT + 1) * (span + 1));
    const originZ = cellZ * STRUCTURE_CELL_SIZE
      + VAULT_CELL_MARGIN
      + Math.floor(this.rand(cellX, cellZ, BURIED_VAULT_SALT + 2) * (span + 1));
    const baseY = VAULT_MIN_Y
      + Math.floor(this.rand(cellX, cellZ, BURIED_VAULT_SALT + 3) * (VAULT_MAX_Y - VAULT_MIN_Y + 1));

    // The whole room must stay below the lowest corner of its footprint, on dry land.
    let lowestGround = CHUNK_HEIGHT;
    for (const [cornerX, cornerZ] of [
      [originX, originZ],
      [originX + size - 1, originZ],
      [originX, originZ + size - 1],
      [originX + size - 1, originZ + size - 1],
    ] as const) {
      const height = this.getSurfaceHeight(cornerX, cornerZ);
      if (height <= SEA_LEVEL + 2) return null;
      lowestGround = Math.min(lowestGround, height);
    }
    if (baseY + VAULT_HEIGHT >= lowestGround) return null;

    const chests = this.rollChests(
      cellX, cellZ, BURIED_VAULT_SALT + 4, originX, originZ, size, baseY + 1
    );
    return { kind: 'vault', originX, originZ, size, baseY, chests };
  }

  private rollChests(
    cellX: number,
    cellZ: number,
    salt: number,
    originX: number,
    originZ: number,
    size: number,
    chestY: number
  ): ReadonlyArray<readonly [number, number, number]> {
    const interior = size - 2;
    const firstX = originX + 1 + Math.floor(this.rand(cellX, cellZ, salt) * interior);
    const firstZ = originZ + 1 + Math.floor(this.rand(cellX, cellZ, salt + 1) * interior);
    const chests: Array<readonly [number, number, number]> = [[firstX, chestY, firstZ]];
    if (this.rand(cellX, cellZ, salt + 2) < CHEST_CHANCE_SECOND) {
      const secondX = originX + 1 + Math.floor(this.rand(cellX, cellZ, salt + 3) * interior);
      const secondZ = originZ + 1 + Math.floor(this.rand(cellX, cellZ, salt + 4) * interior);
      if (secondX !== firstX || secondZ !== firstZ) {
        chests.push([secondX, chestY, secondZ]);
      }
    }
    return chests;
  }

  private stampRuin(
    chunk: Chunk,
    baseX: number,
    baseZ: number,
    layout: RuinLayout
  ): void {
    const { originX, originZ, size, floorY } = layout;
    const setWorld = (wx: number, y: number, wz: number, block: BlockId): void => {
      chunk.set(wx - baseX, y, wz - baseZ, block);
    };

    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        const wx = originX + dx;
        const wz = originZ + dz;
        const height = this.getSurfaceHeight(wx, wz);

        // Clear vegetation and bumps above the floor before building.
        const clearTo = Math.min(CHUNK_HEIGHT - 1, Math.max(height, floorY) + 6);
        for (let y = floorY + 1; y <= clearTo; y++) {
          setWorld(wx, y, wz, BlockId.Air);
        }

        // Foundation for columns that dip below the floor, then the floor slab itself.
        if (height < floorY) {
          for (let y = height; y < floorY; y++) setWorld(wx, y, wz, BlockId.Cobblestone);
        }
        setWorld(wx, floorY, wz, this.ruinStone(wx, wz, floorY, 0.2));

        // Broken wall ring: two courses with deterministic gaps and moss.
        const onRing = dx === 0 || dz === 0 || dx === size - 1 || dz === size - 1;
        if (onRing) {
          for (let course = 1; course <= 2; course++) {
            const y = floorY + course;
            const gapChance = course === 1 ? 0.12 : 0.45;
            if (this.rand(wx * 7 + course, wz * 13, SURFACE_RUIN_SALT + 8) < gapChance) continue;
            setWorld(wx, y, wz, this.ruinStone(wx, wz, y, 0.3));
          }
        }
      }
    }

    // Caches are stamped last so the clearing pass can never erase them.
    for (const [chestX, chestY, chestZ] of layout.chests) {
      setWorld(chestX, chestY, chestZ, BlockId.Chest);
    }
  }

  private stampVault(
    chunk: Chunk,
    baseX: number,
    baseZ: number,
    layout: VaultLayout
  ): void {
    const { originX, originZ, size, baseY } = layout;
    const setWorld = (wx: number, y: number, wz: number, block: BlockId): void => {
      chunk.set(wx - baseX, y, wz - baseZ, block);
    };

    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        const wx = originX + dx;
        const wz = originZ + dz;
        const onRing = dx === 0 || dz === 0 || dx === size - 1 || dz === size - 1;
        const stone = this.rand(wx, wz, BURIED_VAULT_SALT + 8) < 0.22
          ? BlockId.MossStone
          : BlockId.Cobblestone;

        setWorld(wx, baseY, wz, stone); // floor slab
        if (onRing) {
          setWorld(wx, baseY + 1, wz, stone);
          setWorld(wx, baseY + 2, wz, stone);
          setWorld(wx, baseY + 3, wz, stone);
        } else {
          setWorld(wx, baseY + 1, wz, BlockId.Air);
          setWorld(wx, baseY + 2, wz, BlockId.Air);
          setWorld(wx, baseY + 3, wz, BlockId.Cobblestone);
        }
      }
    }

    for (const [chestX, chestY, chestZ] of layout.chests) {
      setWorld(chestX, chestY, chestZ, BlockId.Chest);
    }
  }

  private ruinStone(wx: number, wz: number, y: number, mossChance: number): BlockId {
    return this.rand(wx + y * 13, wz - y * 7, SURFACE_RUIN_SALT + 9) < mossChance
      ? BlockId.MossStone
      : BlockId.Cobblestone;
  }
}
