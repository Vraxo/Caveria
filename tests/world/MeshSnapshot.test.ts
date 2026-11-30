import { describe, expect, it } from 'vitest';
import { buildChunkGrid, STUB_ATLAS } from '../../bench/fixtures';
import { BlockId } from '../../src/content/BlockId';
import type { Chunk } from '../../src/world/Chunk';
import { buildChunkMeshData, type ChunkMeshData } from '../../src/world/ChunkMesher';
import { deserializeMeshData, runMeshJob, type MeshJobRequest } from '../../src/world/meshing/MeshJob';
import {
  createMeshSnapshotBuffers,
  createMeshSnapshotReader,
  HALO_SNAPSHOT_SLICES,
  HALO_SNAPSHOT_VOXELS,
  writeMeshSnapshot,
} from '../../src/world/meshing/MeshSnapshot';

const CHUNK_VOXELS = 16 * 128 * 16;

/** Any call here means the snapshot was incomplete; the mesher must read only snapshot data. */
const forbiddenBlock = (): never => {
  throw new Error('snapshot mesher fell back to the world block getter');
};
const forbiddenLight = (): never => {
  throw new Error('snapshot mesher fell back to the world light getter');
};

function snapshotMesh(
  chunk: Chunk,
  getChunk: (cx: number, cz: number) => Chunk | undefined
): ChunkMeshData {
  const buffers = createMeshSnapshotBuffers();
  const mask = writeMeshSnapshot(buffers, chunk, getChunk);
  const view = createMeshSnapshotReader().read({
    cx: chunk.cx,
    cz: chunk.cz,
    maxNonAirY: chunk.maxNonAirY,
    own: buffers.own,
    halo: buffers.halo,
    mask,
  });
  return buildChunkMeshData(view.chunk, forbiddenBlock, forbiddenLight, STUB_ATLAS, view.getChunk);
}

function authoritativeMesh(
  chunk: Chunk,
  getChunk: (cx: number, cz: number) => Chunk | undefined
): ChunkMeshData {
  const getBlock = (wx: number, wy: number, wz: number): BlockId => {
    const neighbor = getChunk(wx >> 4, wz >> 4);
    return neighbor ? neighbor.get(wx & 15, wy, wz & 15) : BlockId.Air;
  };
  const getLight = (wx: number, wy: number, wz: number): number => {
    const neighbor = getChunk(wx >> 4, wz >> 4);
    return neighbor ? neighbor.light[(wy * 16 + (wz & 15)) * 16 + (wx & 15)] : 0xf0;
  };
  return buildChunkMeshData(chunk, getBlock, getLight, STUB_ATLAS, getChunk);
}

function expectSameMesh(actual: ChunkMeshData, expected: ChunkMeshData): void {
  expect(actual.opaque === null).toBe(expected.opaque === null);
  expect(actual.water === null).toBe(expected.water === null);

  for (const layer of ['opaque', 'water'] as const) {
    const a = actual[layer];
    const b = expected[layer];
    if (!a || !b) continue;
    expect(a.positions.length).toBe(b.positions.length);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.normals)).toEqual(Array.from(b.normals));
    expect(Array.from(a.uvs)).toEqual(Array.from(b.uvs));
    expect(Array.from(a.colors)).toEqual(Array.from(b.colors));
    expect(Array.from(a.indices)).toEqual(Array.from(b.indices));
  }
}

describe('mesh snapshots', () => {
  it('transmits only the one-voxel ring the mesher can reach', () => {
    // 4 edge slices (16 columns x 128 layers) plus 4 corner columns.
    expect(HALO_SNAPSHOT_VOXELS).toBe(4 * 16 * 128 + 4 * 128);
    expect(HALO_SNAPSHOT_SLICES.map((slice) => slice.indices.length)).toEqual([
      16 * 128,
      16 * 128,
      16 * 128,
      16 * 128,
      128,
      128,
      128,
      128,
    ]);

    for (const slice of HALO_SNAPSHOT_SLICES) {
      const onRing = (value: number, offset: number): boolean =>
        (offset === 0 && value >= 0 && value < 16) || (offset !== 0 && (value === 0 || value === 15));
      for (const index of slice.indices) {
        const y = index >> 8;
        const lz = (index >> 4) & 15;
        const lx = index & 15;
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(128);
        // Every transmitted voxel sits on the neighbour's facing edge, never its interior.
        expect(onRing(lx, slice.dx) || onRing(lz, slice.dz)).toBe(true);
      }
      expect(slice.indices.length).toBeLessThan(CHUNK_VOXELS);
    }
  });

  it('matches the main-thread mesher byte for byte on a lit neighborhood', () => {
    const grid = buildChunkGrid({ lit: true });
    expectSameMesh(
      snapshotMesh(grid.center, grid.getChunk),
      authoritativeMesh(grid.center, grid.getChunk)
    );

    // Sanity: the fixture actually produced both layers.
    expect(authoritativeMesh(grid.center, grid.getChunk).opaque).not.toBeNull();
  });

  it('matches the main-thread mesher without lighting', () => {
    const grid = buildChunkGrid({ lit: false });
    expectSameMesh(
      snapshotMesh(grid.center, grid.getChunk),
      authoritativeMesh(grid.center, grid.getChunk)
    );
  });

  it('matches when no neighbour is loaded', () => {
    const grid = buildChunkGrid({ lit: true });
    const isolated = () => undefined;
    expectSameMesh(
      snapshotMesh(grid.center, isolated),
      authoritativeMesh(grid.center, isolated)
    );
  });

  it('matches with a partial neighbourhood', () => {
    const grid = buildChunkGrid({ lit: true });
    // Only the +z row exists: the three missing sides must fall back exactly as the main thread does.
    const partial = (cx: number, cz: number) => (cz > 0 ? grid.getChunk(cx, cz) : undefined);
    expectSameMesh(
      snapshotMesh(grid.center, partial),
      authoritativeMesh(grid.center, partial)
    );
  });

  it('matches for torches, beds, chests, and cross-shaped plants', () => {
    const grid = buildChunkGrid({ lit: true });
    const center = grid.center;

    center.set(0, 60, 8, BlockId.Torch);
    center.set(15, 61, 4, BlockId.CaveShroom);
    center.set(8, 60, 0, BlockId.BedFoot);
    center.set(8, 60, 1, BlockId.BedHead);
    center.set(1, 60, 15, BlockId.Chest);
    center.set(15, 62, 15, BlockId.GlowCrystal);

    expectSameMesh(
      snapshotMesh(center, grid.getChunk),
      authoritativeMesh(center, grid.getChunk)
    );
  });

  it('round-trips mesh buffers through the worker wire format', () => {
    const grid = buildChunkGrid({ lit: true });
    const buffers = createMeshSnapshotBuffers();
    const mask = writeMeshSnapshot(buffers, grid.center, grid.getChunk);

    const request: MeshJobRequest = {
      type: 'mesh',
      requestId: 7,
      cx: grid.center.cx,
      cz: grid.center.cz,
      maxNonAirY: grid.center.maxNonAirY,
      mask,
      own: buffers.own,
      halo: buffers.halo,
    };

    const result = runMeshJob(request, createMeshSnapshotReader());
    expect(result.type).toBe('meshed');
    expect(result.requestId).toBe(7);
    expect(result.own).toBe(buffers.own);
    expect(result.halo).toBe(buffers.halo);

    const expected = authoritativeMesh(grid.center, grid.getChunk);
    const opaque = deserializeMeshData(result.opaque);
    const water = deserializeMeshData(result.water);

    expect(opaque).not.toBeNull();
    expect(Array.from(opaque!.positions)).toEqual(Array.from(expected.opaque!.positions));
    expect(Array.from(opaque!.colors)).toEqual(Array.from(expected.opaque!.colors));
    expect(Array.from(opaque!.indices)).toEqual(Array.from(expected.opaque!.indices));
    expect(Array.from(water!.positions)).toEqual(Array.from(expected.water!.positions));
  });

  it('reuses its reader across jobs and reports absent neighbours as undefined', () => {
    const grid = buildChunkGrid({ lit: true });
    const reader = createMeshSnapshotReader();
    const isolated = (cx: number, cz: number) => (cx === 0 && cz === 0 ? grid.getChunk(cx, cz) : undefined);

    const buffers = createMeshSnapshotBuffers();
    const mask = writeMeshSnapshot(buffers, grid.center, isolated);
    const view = reader.read({
      cx: 0,
      cz: 0,
      maxNonAirY: grid.center.maxNonAirY,
      own: buffers.own,
      halo: buffers.halo,
      mask,
    });

    expect(mask).toBe(0);
    expect(view.getChunk(-1, 0)).toBeUndefined();
    expect(view.getChunk(0, -1)).toBeUndefined();
    expect(view.chunk.data.length).toBe(CHUNK_VOXELS);
    expect(view.chunk.maxNonAirY).toBe(grid.center.maxNonAirY);
  });
});
