import { CHUNK_HEIGHT, CHUNK_SIZE, computeMaxNonAirY } from '../Chunk';

/**
 * Compact wire format for meshing one chunk off the main thread.
 *
 * The mesher samples at most one voxel outside the chunk it is meshing (face neighbours and AO /
 * light taps), so a job only needs the owning chunk plus the *halo* of each of its eight
 * neighbours. Copying full neighbour volumes would be 512 KB per job; the halo below is 8704
 * voxels per buffer. The index sets are derived from the same neighbour mapping the mesher uses,
 * so the two cannot drift.
 */

export const SNAPSHOT_CHUNK_VOXELS = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE;

/** Layout: chunk data (`SNAPSHOT_CHUNK_VOXELS` bytes) followed by chunk light. */
export const SNAPSHOT_OWN_BYTES = SNAPSHOT_CHUNK_VOXELS * 2;

export interface HaloSnapshotSlice {
  readonly dx: number;
  readonly dz: number;
  /** Voxel indices inside that neighbour chunk the mesher can read, in ascending order. */
  readonly indices: Int32Array;
}

const LOCAL_MASK = CHUNK_SIZE - 1;

/** Same precedence as `neighborChunkFor` in `ChunkMesher`: z decides first, then x. */
function neighborOffsetFor(lx: number, lz: number): readonly [number, number] {
  if (lz < 0) {
    if (lx < 0) return [-1, -1];
    if (lx >= CHUNK_SIZE) return [1, -1];
    return [0, -1];
  }
  if (lz >= CHUNK_SIZE) {
    if (lx < 0) return [-1, 1];
    if (lx >= CHUNK_SIZE) return [1, 1];
    return [0, 1];
  }
  return lx < 0 ? [-1, 0] : [1, 0];
}

const HALO_NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

function buildHaloSlices(): HaloSnapshotSlice[] {
  const buckets = HALO_NEIGHBOR_OFFSETS.map(() => new Set<number>());

  for (let lz = -1; lz <= CHUNK_SIZE; lz++) {
    for (let lx = -1; lx <= CHUNK_SIZE; lx++) {
      const insideX = lx >= 0 && lx < CHUNK_SIZE;
      const insideZ = lz >= 0 && lz < CHUNK_SIZE;
      if (insideX && insideZ) continue;

      const [dx, dz] = neighborOffsetFor(lx, lz);
      const bucketIndex = HALO_NEIGHBOR_OFFSETS.findIndex(
        ([ox, oz]) => ox === dx && oz === dz
      );
      const bucket = buckets[bucketIndex];
      const localX = lx & LOCAL_MASK;
      const localZ = lz & LOCAL_MASK;
      for (let y = 0; y < CHUNK_HEIGHT; y++) {
        bucket.add((y * CHUNK_SIZE + localZ) * CHUNK_SIZE + localX);
      }
    }
  }

  return HALO_NEIGHBOR_OFFSETS.map(([dx, dz], index) => ({
    dx,
    dz,
    indices: Int32Array.from(buckets[index]).sort(),
  }));
}

export const HALO_SNAPSHOT_SLICES: readonly HaloSnapshotSlice[] = buildHaloSlices();

export const HALO_SNAPSHOT_VOXELS = HALO_SNAPSHOT_SLICES.reduce(
  (total, slice) => total + slice.indices.length,
  0
);

const HALO_OFFSETS = (() => {
  const offsets = new Int32Array(HALO_SNAPSHOT_SLICES.length);
  let running = 0;
  for (let i = 0; i < HALO_SNAPSHOT_SLICES.length; i++) {
    offsets[i] = running;
    running += HALO_SNAPSHOT_SLICES[i].indices.length;
  }
  return offsets;
})();

/** Layout: halo data (`HALO_SNAPSHOT_VOXELS` bytes) followed by halo light. */
export const SNAPSHOT_HALO_BYTES = HALO_SNAPSHOT_VOXELS * 2;

export interface MeshSnapshotBuffers {
  readonly own: ArrayBuffer;
  readonly halo: ArrayBuffer;
}

export interface MeshSnapshotSource {
  readonly cx: number;
  readonly cz: number;
  readonly maxNonAirY: number;
  readonly data: Uint8Array;
  readonly light: Uint8Array;
}

export type MeshSnapshotNeighborLookup = (cx: number, cz: number) => MeshSnapshotSource | undefined;

export function createMeshSnapshotBuffers(): MeshSnapshotBuffers {
  return {
    own: new ArrayBuffer(SNAPSHOT_OWN_BYTES),
    halo: new ArrayBuffer(SNAPSHOT_HALO_BYTES),
  };
}

/**
 * Copies the owning chunk and the halo of each present neighbour into transferable buffers.
 * Returns a bitmask of which neighbour slices were filled; absent neighbours stay unset, which the
 * worker reports as `undefined` so the mesher falls back to air / full sky exactly as the
 * main-thread lookup does.
 */
export function writeMeshSnapshot(
  buffers: MeshSnapshotBuffers,
  chunk: MeshSnapshotSource,
  getNeighbor: MeshSnapshotNeighborLookup
): number {
  const own = new Uint8Array(buffers.own);
  own.set(chunk.data, 0);
  own.set(chunk.light, SNAPSHOT_CHUNK_VOXELS);

  const halo = new Uint8Array(buffers.halo);
  const haloData = halo.subarray(0, HALO_SNAPSHOT_VOXELS);
  const haloLight = halo.subarray(HALO_SNAPSHOT_VOXELS);

  let mask = 0;
  for (let i = 0; i < HALO_SNAPSHOT_SLICES.length; i++) {
    const slice = HALO_SNAPSHOT_SLICES[i];
    const neighbor = getNeighbor(chunk.cx + slice.dx, chunk.cz + slice.dz);
    if (!neighbor) continue;

    mask |= 1 << i;
    const { indices } = slice;
    const base = HALO_OFFSETS[i];
    const neighborData = neighbor.data;
    const neighborLight = neighbor.light;
    for (let j = 0; j < indices.length; j++) {
      const index = indices[j];
      haloData[base + j] = neighborData[index];
      haloLight[base + j] = neighborLight[index];
    }
  }

  return mask;
}

export interface MeshSnapshotView {
  readonly chunk: MeshSnapshotSource;
  getChunk(cx: number, cz: number): MeshSnapshotSource | undefined;
}

export interface MeshSnapshotRequest {
  readonly cx: number;
  readonly cz: number;
  readonly maxNonAirY: number;
  readonly own: ArrayBuffer;
  readonly halo: ArrayBuffer;
  /** Bit `i` set means `HALO_SNAPSHOT_SLICES[i]` was filled by the sender. */
  readonly mask: number;
}

export interface MeshSnapshotReader {
  read(request: MeshSnapshotRequest): MeshSnapshotView;
}

interface MutableSnapshotChunk {
  cx: number;
  cz: number;
  maxNonAirY: number;
  data: Uint8Array;
  light: Uint8Array;
}


/**
 * Worker-side decoder. Allocates its scratch volumes once and reuses them for every job, so a job
 * costs one halo copy (17 KB) and no allocation. The owning volume is read straight out of the
 * transferred buffer, whose layout matches the chunk layout exactly.
 */
export function createMeshSnapshotReader(): MeshSnapshotReader {
  const neighborVolumes = HALO_SNAPSHOT_SLICES.map(() => ({
    cx: 0,
    cz: 0,
    maxNonAirY: -1,
    data: new Uint8Array(SNAPSHOT_CHUNK_VOXELS),
    light: new Uint8Array(SNAPSHOT_CHUNK_VOXELS),
  }));

  const chunk: MutableSnapshotChunk = {
    cx: 0,
    cz: 0,
    maxNonAirY: -1,
    data: new Uint8Array(SNAPSHOT_CHUNK_VOXELS),
    light: new Uint8Array(SNAPSHOT_CHUNK_VOXELS),
  };

  const read: MeshSnapshotReader['read'] = (request) => {
    const own = new Uint8Array(request.own);
    chunk.cx = request.cx;
    chunk.cz = request.cz;
    chunk.data = own.subarray(0, SNAPSHOT_CHUNK_VOXELS);
    chunk.light = own.subarray(SNAPSHOT_CHUNK_VOXELS, SNAPSHOT_OWN_BYTES);
    chunk.maxNonAirY = request.maxNonAirY >= 0
      ? request.maxNonAirY
      : computeMaxNonAirY(chunk.data);

    const halo = new Uint8Array(request.halo);
    const haloData = halo.subarray(0, HALO_SNAPSHOT_VOXELS);
    const haloLight = halo.subarray(HALO_SNAPSHOT_VOXELS);

    for (let i = 0; i < HALO_SNAPSHOT_SLICES.length; i++) {
      const volume = neighborVolumes[i];
      const slice = HALO_SNAPSHOT_SLICES[i];
      volume.cx = request.cx + slice.dx;
      volume.cz = request.cz + slice.dz;
      // Absent neighbours are reported as `undefined` through `getChunk`, never read.
      if ((request.mask & (1 << i)) === 0) continue;
      const { indices } = slice;
      const base = HALO_OFFSETS[i];
      for (let j = 0; j < indices.length; j++) {
        const index = indices[j];
        volume.data[index] = haloData[base + j];
        volume.light[index] = haloLight[base + j];
      }
    }

    return view(request.mask);
  };

  const view: (mask: number) => MeshSnapshotView = (mask) => ({
    chunk,
    getChunk(cx: number, cz: number) {
      for (let i = 0; i < HALO_SNAPSHOT_SLICES.length; i++) {
        if ((mask & (1 << i)) === 0) continue;
        const volume = neighborVolumes[i];
        if (volume.cx === cx && volume.cz === cz) return volume;
      }
      return undefined;
    },
  });

  return { read };
}
