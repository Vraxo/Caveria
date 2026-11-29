import type * as THREE from 'three';
import { BlockId } from '../content/BlockId';
import { BLOCKS } from '../content/BlockRegistry';
import { CHUNK_HEIGHT, CHUNK_SIZE, Chunk } from './Chunk';
import { FACES } from './meshing/FaceTopology';
import { GeometryBuilder, MeshData } from './meshing/GeometryBuilder';
import { AO_CURVE, LIGHT_CURVE, sampleLightCurve } from './meshing/LightCurves';
import {
  emitBedGeometry,
  emitChestGeometry,
  emitCrossGeometry,
  emitTorchGeometry,
  TileUvProvider,
} from './meshing/SpecialShapeEmitters';
import { createBufferGeometry } from './meshing/ThreeGeometryAdapter';

export type WorldBlockGetter = (wx: number, wy: number, wz: number) => BlockId;
export type WorldLightGetter = (wx: number, wy: number, wz: number) => number;
export type MesherChunkLookup = (cx: number, cz: number) => Chunk | undefined;

export interface ChunkMeshData {
  opaque: MeshData | null;
  water: MeshData | null;
}

const LAYER_SIZE = CHUNK_SIZE * CHUNK_SIZE;

// Flat LUTs avoid BLOCKS[id] object dereferences in hot meshing loops.
const BLOCK_OPAQUE = new Uint8Array(256);
const BLOCK_SHAPE_CUBE = new Uint8Array(256);
const BLOCK_FACES = new Array<(typeof BLOCKS)[BlockId]['faces'] | undefined>(256);
const BLOCK_TRANSPARENT = new Uint8Array(256);
const BLOCK_LIQUID = new Uint8Array(256);
const BLOCK_EMISSIVE = new Uint8Array(256);
for (const [key, def] of Object.entries(BLOCKS)) {
  const id = Number(key);
  if (Number.isInteger(id) && id >= 0 && id < 256) {
    BLOCK_OPAQUE[id] = !def.transparent && !def.liquid && def.shape === 'cube' ? 1 : 0;
    BLOCK_TRANSPARENT[id] = def.transparent ? 1 : 0;
    BLOCK_LIQUID[id] = def.liquid ? 1 : 0;
    BLOCK_EMISSIVE[id] = def.lightEmission > 0 ? 1 : 0;
    BLOCK_SHAPE_CUBE[id] = def.shape === 'cube' ? 1 : 0;
    BLOCK_FACES[id] = def.faces;
  }
}

// Averages of up to four integer light levels always land on (sum / count), so the smooth-lighting
// curve can be precomputed exactly instead of clamped and interpolated per vertex.
const LIGHT_AVG_CURVE = new Float64Array((15 * 4 + 1) * 4);
for (let sum = 0; sum <= 15 * 4; sum++) {
  for (let count = 1; count <= 4; count++) {
    LIGHT_AVG_CURVE[sum * 4 + count - 1] = sampleLightCurve(sum * (1 / count));
  }
}

// Reusable module-level builders avoid allocating fresh typed arrays per chunk.
const sharedOpaqueBuilder = new GeometryBuilder();
const sharedWaterBuilder = new GeometryBuilder();

// Tile UVs only depend on the atlas tile index, but resolving them costs four divisions and a
// fresh array per face. Cache the last resolution of each tile and invalidate per mesh call.
const UV_CACHE_SIZE = 256;
const uvCache = new Float32Array(UV_CACHE_SIZE * 4);
const uvStamp = new Int32Array(UV_CACHE_SIZE).fill(-1);
let uvGeneration = 0;

/** Pure voxel-to-typed-array stage; suitable for transfer from a worker. */
export function buildChunkMeshData(
  chunk: Chunk,
  getWorldBlock: WorldBlockGetter,
  getWorldPackedLight: WorldLightGetter,
  atlas: TileUvProvider,
  getChunk?: MesherChunkLookup
): ChunkMeshData {
  const opaque = sharedOpaqueBuilder;
  const water = sharedWaterBuilder;
  opaque.reset();
  water.reset();
  uvGeneration = (uvGeneration + 1) & 0x7fffffff;

  const cx = chunk.cx;
  const cz = chunk.cz;
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const data = chunk.data;
  const light = chunk.light;

  const maxY = chunk.maxNonAirY >= 0 ? chunk.maxNonAirY : chunk.recomputeMaxNonAirY();
  if (maxY < 0) return { opaque: null, water: null };

  // Pre-fetch the 3x3 chunk neighborhood once so border & AO samples never call string-keyed maps.
  let n00: Chunk | undefined;
  let n10: Chunk | undefined;
  let n20: Chunk | undefined;
  let n01: Chunk | undefined;
  let n21: Chunk | undefined;
  let n02: Chunk | undefined;
  let n12: Chunk | undefined;
  let n22: Chunk | undefined;
  const hasGrid = getChunk !== undefined;
  if (getChunk) {
    n00 = getChunk(cx - 1, cz - 1);
    n10 = getChunk(cx, cz - 1);
    n20 = getChunk(cx + 1, cz - 1);
    n01 = getChunk(cx - 1, cz);
    n21 = getChunk(cx + 1, cz);
    n02 = getChunk(cx - 1, cz + 1);
    n12 = getChunk(cx, cz + 1);
    n22 = getChunk(cx + 1, cz + 1);
  }

  const neighborChunkFor = (lx: number, lz: number): Chunk | undefined => {
    if (lz < 0) {
      if (lx < 0) return n00;
      if (lx >= CHUNK_SIZE) return n20;
      return n10;
    }
    if (lz >= CHUNK_SIZE) {
      if (lx < 0) return n02;
      if (lx >= CHUNK_SIZE) return n22;
      return n12;
    }
    return lx < 0 ? n01 : n21;
  };

  const sampleBlock = (lx: number, y: number, lz: number): number => {
    if (y < 0 || y >= CHUNK_HEIGHT) return 0;
    if ((lx | lz) >= 0 && lx < CHUNK_SIZE && lz < CHUNK_SIZE) {
      return data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
    }
    if (hasGrid) {
      const nc = neighborChunkFor(lx, lz);
      return nc ? nc.data[(y * CHUNK_SIZE + (lz & 15)) * CHUNK_SIZE + (lx & 15)] : 0;
    }
    return getWorldBlock(baseX + lx, y, baseZ + lz);
  };

  const samplePackedLight = (lx: number, y: number, lz: number): number => {
    if (y >= CHUNK_HEIGHT) return 0xf0;
    if (y < 0) return 0x00;
    if ((lx | lz) >= 0 && lx < CHUNK_SIZE && lz < CHUNK_SIZE) {
      return light[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
    }
    if (hasGrid) {
      const nc = neighborChunkFor(lx, lz);
      return nc ? nc.light[(y * CHUNK_SIZE + (lz & 15)) * CHUNK_SIZE + (lx & 15)] : 0xf0;
    }
    return getWorldPackedLight(baseX + lx, y, baseZ + lz);
  };

  for (let y = 0; y <= maxY; y++) {
    const yBase = y * LAYER_SIZE;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const rowBase = yBase + lz * CHUNK_SIZE;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const blockId = data[rowBase + lx] as BlockId;
        if (blockId === BlockId.Air) continue;

        const def = BLOCKS[blockId];
        const isCube = BLOCK_SHAPE_CUBE[blockId] === 1;

        if (!isCube) {
          const shape = def.shape;
          if (shape === 'torch') {
            emitTorchGeometry(opaque, atlas, lx, y, lz, light[rowBase + lx]);
          } else if (shape === 'bed') {
            emitBedGeometry(
              opaque,
              atlas,
              def.faces,
              lx,
              y,
              lz,
              samplePackedLight(lx, y + 1, lz)
            );
          } else if (shape === 'chest') {
            emitChestGeometry(
              opaque,
              atlas,
              def.faces,
              lx,
              y,
              lz,
              samplePackedLight(lx, y + 1, lz)
            );
          } else if (shape === 'cross') {
            emitCrossGeometry(
              opaque,
              atlas,
              def.faces[0],
              lx,
              y,
              lz,
              light[rowBase + lx],
              BLOCK_EMISSIVE[blockId] === 1
            );
          }
          continue;
        }

        const isLiquid = BLOCK_LIQUID[blockId] === 1;
        const isTransparent = BLOCK_TRANSPARENT[blockId] === 1;
        const isEmissive = BLOCK_EMISSIVE[blockId] === 1;
        const builder = isLiquid ? water : opaque;
        const lowerWaterTop = isLiquid && sampleBlock(lx, y + 1, lz) !== BlockId.Water;
        const faces = BLOCK_FACES[blockId] ?? def.faces;

        // Most cubes are buried stone/dirt. When such a voxel and all six neighbours sit inside
        // this chunk, a flat array test rejects it before any per-face work or closure call.
        const solidCube = !isLiquid && !isTransparent;
        if (solidCube && lx > 0 && lx < CHUNK_SIZE - 1 && lz > 0 && lz < CHUNK_SIZE - 1
          && y > 0 && y < maxY) {
          if (BLOCK_OPAQUE[data[rowBase + lx + LAYER_SIZE]] === 1
            && BLOCK_OPAQUE[data[rowBase + lx - LAYER_SIZE]] === 1
            && BLOCK_OPAQUE[data[rowBase + lx + 1]] === 1
            && BLOCK_OPAQUE[data[rowBase + lx - 1]] === 1
            && BLOCK_OPAQUE[data[rowBase + lx + CHUNK_SIZE]] === 1
            && BLOCK_OPAQUE[data[rowBase + lx - CHUNK_SIZE]] === 1) {
            continue;
          }
        }

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const dir = face.dir;
          const nx = lx + dir[0];
          const ny = y + dir[1];
          const nz = lz + dir[2];

          const neighborId = (nx | nz | ny) >= 0 && nx < CHUNK_SIZE && nz < CHUNK_SIZE
            && ny < CHUNK_HEIGHT
            ? data[rowBase + lx + dir[0] + dir[1] * LAYER_SIZE + dir[2] * CHUNK_SIZE]
            : sampleBlock(nx, ny, nz);

          if (isLiquid) {
            if (neighborId === BlockId.Water || BLOCK_OPAQUE[neighborId] === 1) continue;
          } else if (isTransparent) {
            if (neighborId === blockId || BLOCK_OPAQUE[neighborId] === 1) continue;
          } else {
            if (BLOCK_OPAQUE[neighborId] === 1) continue;
          }

          const tile = faces[face.faceIdx];
          let u0: number;
          let v0: number;
          let u1: number;
          let v1: number;
          if (tile < UV_CACHE_SIZE && uvStamp[tile] === uvGeneration) {
            const base = tile * 4;
            u0 = uvCache[base];
            v0 = uvCache[base + 1];
            u1 = uvCache[base + 2];
            v1 = uvCache[base + 3];
          } else {
            const uvBounds = atlas.getTileUVs(tile);
            u0 = uvBounds[0];
            v0 = uvBounds[1];
            u1 = uvBounds[2];
            v1 = uvBounds[3];
            if (tile < UV_CACHE_SIZE) {
              const base = tile * 4;
              uvCache[base] = u0;
              uvCache[base + 1] = v0;
              uvCache[base + 2] = u1;
              uvCache[base + 3] = v1;
              uvStamp[tile] = uvGeneration;
            }
          }

          builder.ensureVertexCapacity(4);
          builder.ensureIndexCapacity(6);
          const baseVertex = builder.vertexCount;

          const centerPacked = (nx | nz | ny) >= 0 && nx < CHUNK_SIZE && nz < CHUNK_SIZE
            && ny < CHUNK_HEIGHT
            ? light[rowBase + lx + dir[0] + dir[1] * LAYER_SIZE + dir[2] * CHUNK_SIZE]
            : samplePackedLight(nx, ny, nz);
          const centerSky = (centerPacked >> 4) & 0xf;
          const centerBlk = centerPacked & 0xf;
          const faceShade = face.shade;
          const d0 = dir[0];
          const d1 = dir[1];
          const d2 = dir[2];
          const corners = face.corners;

          let cl0 = 0;
          let cl1 = 0;
          let cl2 = 0;
          let cl3 = 0;

          // AO and light taps reach at most one voxel from the face. When the whole 3x3x3
          // neighbourhood is inside this chunk, index the arrays directly (no bounds checks,
          // no closure call) instead of going through the sampler callbacks.
          const safeSamples = lx > 0 && lx < CHUNK_SIZE - 1
            && lz > 0 && lz < CHUNK_SIZE - 1
            && y > 0 && y < maxY;

          for (let cIdx = 0; cIdx < 4; cIdx++) {
            const corner = corners[cIdx];
            const cPos = corner.pos;
            const px = lx + cPos[0];
            let py = y + cPos[1];
            const pz = lz + cPos[2];
            if (lowerWaterTop && cPos[1] === 1) py -= 0.12;

            const u = corner.uv[0] === 0 ? u0 : u1;
            const v = corner.uv[1] === 0 ? v0 : v1;

            if (isEmissive) {
              if (cIdx === 0) cl0 = 30;
              else if (cIdx === 1) cl1 = 30;
              else if (cIdx === 2) cl2 = 30;
              else cl3 = 30;
              builder.pushVertexFast(px, py, pz, d0, d1, d2, u, v, 1.0, LIGHT_CURVE[centerSky], 1.0);
              continue;
            }

            const ao = corner.ao;
            const ao0 = ao[0];
            const ao1 = ao[1];
            const ao2 = ao[2];

            const off1 = ao0[0] + ao0[2] * CHUNK_SIZE + ao0[1] * LAYER_SIZE;
            const off2 = ao1[0] + ao1[2] * CHUNK_SIZE + ao1[1] * LAYER_SIZE;
            const offC = ao2[0] + ao2[2] * CHUNK_SIZE + ao2[1] * LAYER_SIZE;
            const s1x = lx + ao0[0];
            const s1y = y + ao0[1];
            const s1z = lz + ao0[2];
            const s2x = lx + ao1[0];
            const s2y = y + ao1[1];
            const s2z = lz + ao1[2];
            const cxPos = lx + ao2[0];
            const cyPos = y + ao2[1];
            const czPos = lz + ao2[2];

            const o1 = BLOCK_OPAQUE[safeSamples
              ? data[rowBase + lx + off1]
              : sampleBlock(s1x, s1y, s1z)];
            const o2 = BLOCK_OPAQUE[safeSamples
              ? data[rowBase + lx + off2]
              : sampleBlock(s2x, s2y, s2z)];
            const oc = BLOCK_OPAQUE[safeSamples
              ? data[rowBase + lx + offC]
              : sampleBlock(cxPos, cyPos, czPos)];

            const aoLevel = isLiquid ? 3 : o1 && o2 ? 0 : 3 - (o1 + o2 + oc);

            let skySum = centerSky;
            let blkSum = centerBlk;
            let count = 1;

            if (!o1) {
              const p1 = safeSamples
                ? light[rowBase + lx + off1]
                : samplePackedLight(s1x, s1y, s1z);
              skySum += p1 >> 4;
              blkSum += p1 & 0xf;
              count++;
            }
            if (!o2) {
              const p2 = safeSamples
                ? light[rowBase + lx + off2]
                : samplePackedLight(s2x, s2y, s2z);
              skySum += p2 >> 4;
              blkSum += p2 & 0xf;
              count++;
            }
            if (!(o1 && o2) && !oc) {
              const pc = safeSamples
                ? light[rowBase + lx + offC]
                : samplePackedLight(cxPos, cyPos, czPos);
              skySum += pc >> 4;
              blkSum += pc & 0xf;
              count++;
            }

            const curveIndex = count - 1;
            const skyNorm = LIGHT_AVG_CURVE[skySum * 4 + curveIndex];
            const blkNorm = LIGHT_AVG_CURVE[blkSum * 4 + curveIndex];
            const shadeAO = faceShade * AO_CURVE[aoLevel];
            const cl = shadeAO * (skyNorm > blkNorm ? skyNorm : blkNorm);

            if (cIdx === 0) cl0 = cl;
            else if (cIdx === 1) cl1 = cl;
            else if (cIdx === 2) cl2 = cl;
            else cl3 = cl;

            builder.pushVertexFast(px, py, pz, d0, d1, d2, u, v, shadeAO, skyNorm, blkNorm);
          }

          if (Math.abs(cl0 - cl2) < Math.abs(cl1 - cl3)) {
            builder.pushQuadIndicesFast(
              baseVertex, baseVertex + 1, baseVertex + 2,
              baseVertex, baseVertex + 2, baseVertex + 3
            );
          } else {
            builder.pushQuadIndicesFast(
              baseVertex + 1, baseVertex + 2, baseVertex + 3,
              baseVertex + 1, baseVertex + 3, baseVertex
            );
          }
        }
      }
    }
  }

  return {
    opaque: opaque.toMeshData(),
    water: water.toMeshData(),
  };
}

/** Main-thread compatibility adapter used by World; mesh data itself remains Three.js-independent. */
export function buildChunkGeometries(
  chunk: Chunk,
  getWorldBlock: WorldBlockGetter,
  getWorldPackedLight: WorldLightGetter,
  atlas: TileUvProvider,
  getChunk?: MesherChunkLookup
): { opaque: THREE.BufferGeometry | null; water: THREE.BufferGeometry | null } {
  const data = buildChunkMeshData(chunk, getWorldBlock, getWorldPackedLight, atlas, getChunk);
  return {
    opaque: createBufferGeometry(data.opaque),
    water: createBufferGeometry(data.water),
  };
}
