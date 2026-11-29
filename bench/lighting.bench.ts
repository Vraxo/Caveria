import { bench, describe } from 'vitest';
import { BlockId } from '../src/content/BlockId';
import { CHUNK_SIZE, Chunk } from '../src/world/Chunk';
import { initializeChunkLighting, updateLightingAtEdit } from '../src/world/Lighting';
import { buildChunkGrid } from './fixtures';

const unlitGrid = buildChunkGrid({ lit: false });
const litGrid = buildChunkGrid({ lit: true });
// A freshly generated chunk arrives unlit while its neighbours are already lit; that is the
// common load case, and it needs far fewer propagation seeds than the all-dark worst case.
const warmGrid = buildChunkGrid({ lit: true });
const markDirty = (): void => {};

const sink: { value: number } = { value: 0 };

// Pick a solid voxel near the top of the center chunk for the occlusion/removal bench.
function findSolidVoxel(chunk: Chunk): { lx: number; y: number; lz: number } | null {
  for (let y = Math.min(chunk.maxNonAirY, 80); y >= 8; y--) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        if (chunk.get(lx, y, lz) === BlockId.Stone) return { lx, y, lz };
      }
    }
  }
  return null;
}

const solid = findSolidVoxel(litGrid.center);
if (!solid) throw new Error('bench fixture has no exposed stone voxel');

const solidWx = solid.lx;
const solidWy = solid.y;
const solidWz = solid.lz;

// A torch just above the chunk's highest block: open sky, so block-light spreading has room to run.
const torchY = Math.min(litGrid.center.maxNonAirY + 1, 127);
const torch = { lx: 8, y: torchY, lz: 8 };

describe('lighting', () => {
  bench(
    'initializeChunkLighting — chunk beside lit neighbours (typical load)',
    () => {
      warmGrid.center.light.fill(0);
      initializeChunkLighting(warmGrid.center, warmGrid.getChunk, markDirty);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'initializeChunkLighting — chunk with unlit neighbours (worst case)',
    () => {
      unlitGrid.resetLight();
      initializeChunkLighting(unlitGrid.center, unlitGrid.getChunk, markDirty);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'updateLightingAtEdit — light-increasing edit (torch placed)',
    () => {
      litGrid.restore();
      litGrid.center.set(torch.lx, torch.y, torch.lz, BlockId.Torch);
      sink.value = updateLightingAtEdit(
        torch.lx,
        torch.y,
        torch.lz,
        BlockId.Air,
        BlockId.Torch,
        litGrid.getChunk
      ).size;
    },
    { time: 1000, warmupTime: 300 }
  );

  bench(
    'updateLightingAtEdit — stone broken (light-increasing path)',
    () => {
      litGrid.restore();
      litGrid.center.set(solidWx, solidWy, solidWz, BlockId.Air);
      sink.value = updateLightingAtEdit(
        solidWx,
        solidWy,
        solidWz,
        BlockId.Stone,
        BlockId.Air,
        litGrid.getChunk
      ).size;
    },
    { time: 1000, warmupTime: 300 }
  );

  bench(
    'updateLightingAtEdit — opaque block placed (radius-15 rebuild)',
    () => {
      litGrid.restore();
      litGrid.center.set(torch.lx, torch.y, torch.lz, BlockId.Stone);
      sink.value = updateLightingAtEdit(
        torch.lx,
        torch.y,
        torch.lz,
        BlockId.Air,
        BlockId.Stone,
        litGrid.getChunk
      ).size;
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'updateLightingAtEdit — opaque block placed on a chunk corner',
    () => {
      litGrid.restore();
      litGrid.center.set(0, torch.y, 0, BlockId.Stone);
      sink.value = updateLightingAtEdit(0, torch.y, 0, BlockId.Air, BlockId.Stone, litGrid.getChunk).size;
    },
    { time: 1500, warmupTime: 300 }
  );
});
