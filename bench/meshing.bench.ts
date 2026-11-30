import { bench, describe } from 'vitest';
import { buildChunkMeshData } from '../src/world/ChunkMesher';
import { runMeshJob, type MeshJobRequest } from '../src/world/meshing/MeshJob';
import {
  createMeshSnapshotBuffers,
  createMeshSnapshotReader,
  writeMeshSnapshot,
} from '../src/world/meshing/MeshSnapshot';
import { buildChunkGrid, STUB_ATLAS } from './fixtures';

const grid = buildChunkGrid({ lit: true });

const sink: { value: number } = { value: 0 };
const snapshotBuffers = createMeshSnapshotBuffers();
const workerReader = createMeshSnapshotReader();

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
    'writeMeshSnapshot — main-thread cost per worker dispatch (own + 8 halos)',
    () => {
      sink.value = writeMeshSnapshot(snapshotBuffers, grid.center, grid.getChunk);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'runMeshJob — worker-side meshing from a snapshot',
    () => {
      const mask = writeMeshSnapshot(snapshotBuffers, grid.center, grid.getChunk);
      const request: MeshJobRequest = {
        type: 'mesh',
        requestId: 1,
        cx: grid.center.cx,
        cz: grid.center.cz,
        maxNonAirY: grid.center.maxNonAirY,
        mask,
        own: snapshotBuffers.own,
        halo: snapshotBuffers.halo,
      };
      const result = runMeshJob(request, workerReader);
      sink.value = result.opaque ? result.opaque.indices.byteLength : 0;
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
