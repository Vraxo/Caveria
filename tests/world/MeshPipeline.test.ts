import { describe, expect, it } from 'vitest';
import { buildChunkGrid } from '../../bench/fixtures';
import { getSubTileUVs, getTileUVs } from '../../src/rendering/textures/AtlasLayout';
import { buildChunkMeshData } from '../../src/world/ChunkMesher';
import { MeshPipeline } from '../../src/world/MeshPipeline';
import { InProcessMeshWorker } from '../fixtures/InProcessMeshWorker';

/** The worker resolves tile UVs from the real atlas layout, so expectations must too. */
const WORKER_ATLAS = { getTileUVs, getSubTileUVs };

function pipelineWith(worker: InProcessMeshWorker): MeshPipeline {
  return new MeshPipeline({ createWorker: () => worker, poolSize: 1 });
}

describe('MeshPipeline', () => {
  it('meshes a chunk off-thread and returns the same buffers as the sync path', async () => {
    const grid = buildChunkGrid({ lit: true });
    const worker = new InProcessMeshWorker();
    const pipeline = pipelineWith(worker);

    expect(pipeline.supported).toBe(true);
    const meshed = await pipeline.submit(grid.center, grid.getChunk);

    const expected = buildChunkMeshData(
      grid.center,
      grid.getBlock,
      grid.getLight,
      WORKER_ATLAS,
      grid.getChunk
    );

    expect(meshed.cx).toBe(0);
    expect(meshed.cz).toBe(0);
    expect(meshed.opaque).not.toBeNull();
    expect(Array.from(meshed.opaque!.positions)).toEqual(Array.from(expected.opaque!.positions));
    expect(Array.from(meshed.opaque!.normals)).toEqual(Array.from(expected.opaque!.normals));
    expect(Array.from(meshed.opaque!.uvs)).toEqual(Array.from(expected.opaque!.uvs));
    expect(Array.from(meshed.opaque!.colors)).toEqual(Array.from(expected.opaque!.colors));
    expect(Array.from(meshed.opaque!.indices)).toEqual(Array.from(expected.opaque!.indices));
    expect(Array.from(meshed.water!.positions)).toEqual(Array.from(expected.water!.positions));

    // Snapshot buffers come back from the worker and are recycled.
    expect(worker.requests).toHaveLength(1);
    expect(worker.requests[0].mask).not.toBe(0);
  });

  it('reuses the same snapshot buffers for back-to-back jobs', async () => {
    const grid = buildChunkGrid({ lit: true });
    const worker = new InProcessMeshWorker();
    const pipeline = pipelineWith(worker);

    await pipeline.submit(grid.center, grid.getChunk);
    await pipeline.submit(grid.center, grid.getChunk);

    expect(worker.requests).toHaveLength(2);
    expect(worker.requests[1].own).toBe(worker.requests[0].own);
    expect(worker.requests[1].halo).toBe(worker.requests[0].halo);
    expect(pipeline.inFlight).toBe(0);
  });

  it('tracks in-flight jobs and stops accepting work while the pool is saturated', async () => {
    const grid = buildChunkGrid({ lit: true });
    const pipeline = pipelineWith(new InProcessMeshWorker());

    const first = pipeline.submit(grid.center, grid.getChunk);
    const second = pipeline.submit(grid.center, grid.getChunk);
    expect(pipeline.inFlight).toBe(2);
    expect(pipeline.canAccept).toBe(false);

    await Promise.all([first, second]);
    expect(pipeline.inFlight).toBe(0);
    expect(pipeline.canAccept).toBe(true);
  });

  it('rejects pending jobs and reports failure when a worker errors', async () => {
    const grid = buildChunkGrid({ lit: true });
    const worker = new InProcessMeshWorker();
    const pipeline = pipelineWith(worker);

    worker.failNext = true;
    await expect(pipeline.submit(grid.center, grid.getChunk)).rejects.toThrow('mesh worker exploded');
    expect(pipeline.failed).toBe(true);
    expect(pipeline.inFlight).toBe(0);
    // The broken slot is gone, so nothing pretends to accept more work.
    expect(pipeline.canAccept).toBe(false);
  });

  it('is unsupported when no worker can be constructed', async () => {
    const grid = buildChunkGrid({ lit: true });
    const pipeline = new MeshPipeline({
      createWorker: () => {
        throw new Error('no workers here');
      },
    });

    expect(pipeline.supported).toBe(false);
    expect(pipeline.canAccept).toBe(false);
    await expect(pipeline.submit(grid.center, grid.getChunk)).rejects.toThrow(
      'Mesh worker is unavailable'
    );
  });
});
