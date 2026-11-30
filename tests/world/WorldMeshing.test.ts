import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { TextureAtlas } from '../../src/rendering/TextureAtlas';
import { getSubTileUVs, getTileUVs } from '../../src/rendering/textures/AtlasLayout';
import { MeshPipeline } from '../../src/world/MeshPipeline';
import { World, type WorldOptions } from '../../src/world/World';
import { InProcessMeshWorker } from '../fixtures/InProcessMeshWorker';

const SPAWN_X = 8.5;
const SPAWN_Z = 8.5;

function createWorld(options: WorldOptions = {}): World {
  const atlas = {
    texture: new THREE.Texture(),
    getTileUVs,
    getSubTileUVs,
  } as unknown as TextureAtlas;
  return new World(new THREE.Scene(), atlas, 424242, 1, [], 'standard', undefined, options);
}

function createWorkerPipeline(worker: InProcessMeshWorker): MeshPipeline {
  return new MeshPipeline({ createWorker: () => worker, poolSize: 1 });
}

/** Lets queued worker results and promises run. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function streamFrames(world: World, frames: number): Promise<void> {
  for (let i = 0; i < frames; i++) {
    world.updateStreaming(SPAWN_X, SPAWN_Z);
    await settle();
  }
}

function positionsOf(world: World, cx = 0, cz = 0): number[] {
  const mesh = world.getChunk(cx, cz)?.opaqueMesh;
  expect(mesh).not.toBeNull();
  return Array.from(mesh!.geometry.getAttribute('position').array as Float32Array);
}

describe('World worker meshing', () => {
  it('meshes off-thread when a pool is available and on-thread when it is not', () => {
    expect(createWorld({ meshPipeline: createWorkerPipeline(new InProcessMeshWorker()) }).meshingOffThread).toBe(true);
    expect(createWorld().meshingOffThread).toBe(false);
  });

  it('produces the same geometry as the synchronous mesher', async () => {
    const worker = new InProcessMeshWorker();
    const asyncWorld = createWorld({ meshPipeline: createWorkerPipeline(worker) });
    const syncWorld = createWorld();

    syncWorld.updateStreaming(SPAWN_X, SPAWN_Z);
    await streamFrames(asyncWorld, 12);

    expect(worker.requests.length).toBeGreaterThan(0);
    expect(positionsOf(asyncWorld)).toEqual(positionsOf(syncWorld));
    expect(asyncWorld.getChunk(0, 0)!.dirty).toBe(false);
  });

  it('drops a mesh built from a snapshot that an edit superseded', async () => {
    const worker = new InProcessMeshWorker();
    const world = createWorld({ meshPipeline: createWorkerPipeline(worker) });
    const syncWorld = createWorld();
    syncWorld.updateStreaming(SPAWN_X, SPAWN_Z);

    await streamFrames(world, 12);
    const chunk = world.getChunk(0, 0)!;
    expect(chunk.opaqueMesh).not.toBeNull();

    // Job A is snapshotted at revision R1, then the chunk is edited again (R2) before A lands.
    worker.deferResponses = true;
    world.setBlock(4, 70, 4, BlockId.Stone);
    world.updateStreaming(SPAWN_X, SPAWN_Z);
    const dispatched = worker.requests.length;
    expect(dispatched).toBeGreaterThan(0);
    world.setBlock(5, 70, 5, BlockId.Stone);

    // Delivering the stale result must not clear the newer edit's dirty flag.
    worker.deferResponses = false;
    worker.release();
    await settle();
    world.updateStreaming(SPAWN_X, SPAWN_Z);
    expect(worker.requests.length).toBeGreaterThan(dispatched);

    await streamFrames(world, 12);

    // Same edits through the synchronous path must reach the same geometry.
    syncWorld.setBlock(4, 70, 4, BlockId.Stone);
    syncWorld.setBlock(5, 70, 5, BlockId.Stone);
    syncWorld.updateStreaming(SPAWN_X, SPAWN_Z);

    expect(positionsOf(world)).toEqual(positionsOf(syncWorld));
    expect(world.getChunk(0, 0)!.dirty).toBe(false);
  });
});
