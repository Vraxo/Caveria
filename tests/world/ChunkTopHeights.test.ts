import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { CHUNK_HEIGHT, Chunk } from '../../src/world/Chunk';

describe('Chunk column top heights', () => {
  it('tracks the highest non-air voxel per column as blocks are set', () => {
    const chunk = new Chunk(0, 0);
    expect(chunk.columnTop[2 * 16 + 3]).toBe(-1);

    chunk.set(3, 12, 2, BlockId.Stone);
    chunk.set(3, 40, 2, BlockId.Grass);
    expect(chunk.columnTop[2 * 16 + 3]).toBe(40);
    expect(chunk.maxNonAirY).toBe(40);

    // Removing the top block leaves a stale (never too low) height, which is safe for skipping sky.
    chunk.set(3, 40, 2, BlockId.Air);
    expect(chunk.columnTop[2 * 16 + 3]).toBeGreaterThanOrEqual(40);
  });

  it('rebuilds heights and the chunk maximum from raw data after a bulk load', () => {
    const chunk = new Chunk(0, 0);
    // Emulate worker ingest / save replay, which writes the data array directly.
    chunk.data[(20 * 16 + 5) * 16 + 7] = BlockId.Stone;
    chunk.data[(60 * 16 + 9) * 16 + 1] = BlockId.Dirt;

    expect(chunk.columnTop[5 * 16 + 7]).toBe(-1);
    chunk.recomputeTopHeights();

    expect(chunk.columnTop[5 * 16 + 7]).toBe(20);
    expect(chunk.columnTop[9 * 16 + 1]).toBe(60);
    expect(chunk.columnTop[0]).toBe(-1);
    expect(chunk.maxNonAirY).toBe(60);
  });

  it('ignores out-of-range writes and keeps the chunk maximum in sync', () => {
    const chunk = new Chunk(0, 0);
    chunk.set(0, CHUNK_HEIGHT, 0, BlockId.Stone);
    expect(chunk.maxNonAirY).toBe(-1);
    expect(chunk.columnTop[0]).toBe(-1);
  });
});
