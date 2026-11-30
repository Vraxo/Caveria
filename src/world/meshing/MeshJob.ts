import { getSubTileUVs, getTileUVs } from '../../rendering/textures/AtlasLayout';
import { buildChunkMeshData } from '../ChunkMesher';
import type { MeshData } from './GeometryBuilder';
import { type MeshSnapshotReader, type MeshSnapshotRequest } from './MeshSnapshot';
import type { TileUvProvider } from './SpecialShapeEmitters';

/**
 * Worker-side meshing job. The worker and the synchronous test/fake-worker paths run the exact
 * same code here, so "identical to the main-thread mesher" is a property of the build, not of a
 * careful reimplementation.
 */

/** Tile UVs come from the shared atlas layout, so no atlas state is serialized per job. */
const WORKER_ATLAS: TileUvProvider = { getTileUVs, getSubTileUVs };

export interface MeshJobRequest extends MeshSnapshotRequest {
  readonly type: 'mesh';
  readonly requestId: number;
}

export interface SerializedMeshData {
  readonly positions: ArrayBuffer;
  readonly normals: ArrayBuffer;
  readonly uvs: ArrayBuffer;
  readonly colors: ArrayBuffer;
  readonly indices: ArrayBuffer;
  /** 2 for `Uint16Array` indices, 4 for `Uint32Array`. */
  readonly indexBytes: 2 | 4;
}

export interface MeshJobResult {
  readonly type: 'meshed';
  readonly requestId: number;
  readonly cx: number;
  readonly cz: number;
  readonly opaque: SerializedMeshData | null;
  readonly water: SerializedMeshData | null;
  /** Input buffers, handed back so the caller can recycle them instead of reallocating. */
  readonly own: ArrayBuffer;
  readonly halo: ArrayBuffer;
}

export function serializeMeshData(mesh: MeshData | null): SerializedMeshData | null {
  if (!mesh) return null;
  // `toMeshData()` returns exact-length copies, so each buffer is fully owned by this meshes's
  // result and can be transferred without touching a builder's backing store.
  return {
    positions: mesh.positions.buffer as ArrayBuffer,
    normals: mesh.normals.buffer as ArrayBuffer,
    uvs: mesh.uvs.buffer as ArrayBuffer,
    colors: mesh.colors.buffer as ArrayBuffer,
    indices: mesh.indices.buffer as ArrayBuffer,
    indexBytes: mesh.indices instanceof Uint16Array ? 2 : 4,
  };
}

export function deserializeMeshData(data: SerializedMeshData | null): MeshData | null {
  if (!data) return null;
  return {
    positions: new Float32Array(data.positions),
    normals: new Float32Array(data.normals),
    uvs: new Float32Array(data.uvs),
    colors: new Float32Array(data.colors),
    indices: data.indexBytes === 2 ? new Uint16Array(data.indices) : new Uint32Array(data.indices),
  };
}

export function runMeshJob(
  request: MeshJobRequest,
  reader: MeshSnapshotReader
): MeshJobResult {
  const view = reader.read(request);
  const mesh = buildChunkMeshData(
    view.chunk,
    () => 0,
    () => 0xf0,
    WORKER_ATLAS,
    view.getChunk
  );

  return {
    type: 'meshed',
    requestId: request.requestId,
    cx: request.cx,
    cz: request.cz,
    opaque: serializeMeshData(mesh.opaque),
    water: serializeMeshData(mesh.water),
    own: request.own,
    halo: request.halo,
  };
}

/** Everything a worker can hand over without a structured clone. */
export function meshJobTransfers(result: MeshJobResult): Transferable[] {
  const transfers: Transferable[] = [result.own, result.halo];
  for (const mesh of [result.opaque, result.water]) {
    if (!mesh) continue;
    transfers.push(mesh.positions, mesh.normals, mesh.uvs, mesh.colors, mesh.indices);
  }
  return transfers;
}
