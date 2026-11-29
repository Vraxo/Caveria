import { bench, describe } from 'vitest';
import { buildChunkMeshData } from '../src/world/ChunkMesher';
import { buildChunkGrid, STUB_ATLAS } from './fixtures';

const grid = buildChunkGrid({ lit: true });

const sink: { value: number } = { value: 0 };

describe('meshing', () => {
  bench(
    'buildChunkMeshData — 3x3 fast path (opaque + water buffers)',
    () => {
      const mesh = buildChunkMeshData(
        grid.center,
        grid.getBlock,
        grid.getLight,
        STUB_ATLAS,
        grid.getChunk
      );
      sink.value = mesh.opaque ? mesh.opaque.indices.length : 0;
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'buildChunkMeshData — fallback world-getter path',
    () => {
      const mesh = buildChunkMeshData(grid.center, grid.getBlock, grid.getLight, STUB_ATLAS);
      sink.value = mesh.opaque ? mesh.opaque.indices.length : 0;
    },
    { time: 1500, warmupTime: 300 }
  );
});
