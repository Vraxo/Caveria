import { BlockId } from '../src/content/BlockId';
import { CHUNK_SIZE, Chunk } from '../src/world/Chunk';
import { initializeChunkLighting } from '../src/world/Lighting';
import { TerrainGen } from '../src/world/TerrainGen';

/** Fixed seed so benchmark input is byte-identical between runs and machines. */
export const BENCH_SEED = 0x5eed_1e55;

/** 3x3 chunk neighborhood: enough for lighting bleed and the mesher's fast path. */
export const GRID_RADIUS = 1;

export const STUB_ATLAS = {
  getTileUVs: (): [number, number, number, number] => [0, 0, 0.125, 0.125],
  getSubTileUVs: (): [number, number, number, number] => [0, 0, 0.125, 0.125],
};

export interface ChunkGrid {
  readonly chunks: Map<number, Chunk>;
  readonly center: Chunk;
  getChunk(cx: number, cz: number): Chunk | undefined;
  getBlock(wx: number, wy: number, wz: number): BlockId;
  getLight(wx: number, wy: number, wz: number): number;
  /** Zeroes every light nibble so re-running `initializeChunkLighting` starts cold. */
  resetLight(): void;
  /** Restores generated block data and lighting to the state captured at build time. */
  restore(): void;
}

/**
 * Generates a deterministic chunk neighborhood. `lit` runs the initial lighting pass so meshing
 * and edit benches start from a warm, realistic chunk; leave it false to bench that pass itself.
 */
export function buildChunkGrid(options: { lit: boolean; radius?: number }): ChunkGrid {
  const radius = options.radius ?? GRID_RADIUS;
  const generator = new TerrainGen(BENCH_SEED);
  const chunks = new Map<number, Chunk>();

  for (let cz = -radius; cz <= radius; cz++) {
    for (let cx = -radius; cx <= radius; cx++) {
      const chunk = new Chunk(cx, cz);
      generator.populateChunk(chunk);
      chunks.set(Chunk.numKey(cx, cz), chunk);
    }
  }

  const getChunk = (cx: number, cz: number): Chunk | undefined =>
    chunks.get(Chunk.numKey(cx, cz));

  if (options.lit) {
    for (const chunk of chunks.values()) initializeChunkLighting(chunk, getChunk, () => {});
  }

  const center = getChunk(0, 0);
  if (!center) throw new Error('bench fixture is missing its center chunk');

  const pristine = new Map<
    number,
    { data: Uint8Array; light: Uint8Array; maxNonAirY: number }
  >();
  for (const [key, chunk] of chunks) {
    pristine.set(key, {
      data: chunk.data.slice(),
      light: chunk.light.slice(),
      maxNonAirY: chunk.maxNonAirY,
    });
  }

  const getBlock = (wx: number, wy: number, wz: number): BlockId => {
    const chunk = getChunk(wx >> 4, wz >> 4);
    return chunk ? chunk.get(wx & 15, wy, wz & 15) : BlockId.Air;
  };

  const getLight = (wx: number, wy: number, wz: number): number => {
    const chunk = getChunk(wx >> 4, wz >> 4);
    return chunk ? chunk.light[(wy * CHUNK_SIZE + (wz & 15)) * CHUNK_SIZE + (wx & 15)] : 0xf0;
  };

  return {
    chunks,
    center,
    getChunk,
    getBlock,
    getLight,
    resetLight(): void {
      for (const chunk of chunks.values()) chunk.light.fill(0);
    },
    restore(): void {
      for (const [key, chunk] of chunks) {
        const saved = pristine.get(key);
        if (!saved) continue;
        chunk.data.set(saved.data);
        chunk.light.set(saved.light);
        chunk.maxNonAirY = saved.maxNonAirY;
        chunk.dirty = true;
        chunk.lightDirty = true;
      }
    },
  };
}
