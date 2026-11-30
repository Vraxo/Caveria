import { bench, describe } from 'vitest';
import { BlockId } from '../src/content/BlockId';
import { CHUNK_SIZE, Chunk } from '../src/world/Chunk';
import { initializeChunkLighting, updateLightingAtEdit } from '../src/world/Lighting';
import { buildChunkGrid } from './fixtures';

const unlitGrid = buildChunkGrid({ lit: false });
const litGrid = buildChunkGrid({ lit: true });
const markDirty = (): void => {};
// A freshly generated chunk arrives unlit while its neighbours are already lit; that is the
// common load case, and it needs far fewer propagation seeds than the all-dark worst case.
const warmGrid = buildChunkGrid({ lit: true });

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

/**
 * Streaming fixture: a player walking along +x ingests chunks column by column, nearest row first,
 * so every chunk is lit while everything behind it is lit and everything ahead is still missing.
 * The two benches above bracket this case without measuring it — the "typical" one has all four
 * neighbours loaded and lit, the "worst case" one has all four loaded and dark.
 */
const STREAM_RADIUS = 2;
const STREAM_FRONTIER = { cx: 1, cz: 0 };
const streamGrid = buildChunkGrid({ lit: false, radius: STREAM_RADIUS });

function streamingOrder(radius: number): Array<{ cx: number; cz: number }> {
  const order: Array<{ cx: number; cz: number }> = [];
  for (let cx = -radius; cx <= radius; cx++) {
    for (let dz = 0; dz <= radius; dz++) {
      if (dz === 0) order.push({ cx, cz: 0 });
      else order.push({ cx, cz: -dz }, { cx, cz: dz });
    }
  }
  return order;
}

const warmKeys = new Set<number>();
for (const { cx, cz } of streamingOrder(STREAM_RADIUS)) {
  if (cx > 0) break; // the frontier column has not been ingested yet
  const chunk = streamGrid.getChunk(cx, cz);
  if (!chunk) continue;
  warmKeys.add(Chunk.numKey(cx, cz));
  initializeChunkLighting(
    chunk,
    (qx, qz) => (warmKeys.has(Chunk.numKey(qx, qz)) ? streamGrid.getChunk(qx, qz) : undefined),
    markDirty
  );
}

const frontierChunk = streamGrid.getChunk(STREAM_FRONTIER.cx, STREAM_FRONTIER.cz);
if (!frontierChunk) throw new Error('streaming fixture is missing its frontier chunk');

const warmLight = new Map<number, Uint8Array>();
for (const chunk of streamGrid.chunks.values()) {
  warmLight.set(Chunk.numKey(chunk.cx, chunk.cz), chunk.light.slice());
}

/** Replays the state a walk arrives with, including the bleed the previous iteration caused. */
function restoreWarmLight(): void {
  for (const chunk of streamGrid.chunks.values()) {
    const saved = warmLight.get(Chunk.numKey(chunk.cx, chunk.cz));
    if (saved) chunk.light.set(saved);
  }
}

/** Only the chunks the player has already walked past exist yet. */
function landedOnly(cx: number, cz: number): Chunk | undefined {
  if (cx > 0 && !(cx === STREAM_FRONTIER.cx && cz === STREAM_FRONTIER.cz)) return undefined;
  return streamGrid.getChunk(cx, cz);
}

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

describe('lighting — streaming frontier', () => {
  bench(
    'initializeChunkLighting — frontier chunk, leading neighbours not generated',
    () => {
      restoreWarmLight();
      initializeChunkLighting(frontierChunk, landedOnly, markDirty);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'initializeChunkLighting — frontier chunk, leading neighbours present but unlit',
    () => {
      restoreWarmLight();
      initializeChunkLighting(frontierChunk, streamGrid.getChunk, markDirty);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'fixture restore — replay warm light (not a lighting path)',
    () => {
      restoreWarmLight();
    },
    { time: 500, warmupTime: 100 }
  );
});
