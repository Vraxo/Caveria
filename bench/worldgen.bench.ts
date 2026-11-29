import { bench, describe } from 'vitest';
import { CHUNK_SIZE, Chunk } from '../src/world/Chunk';
import { TerrainGen } from '../src/world/TerrainGen';
import { BENCH_SEED } from './fixtures';

const generator = new TerrainGen(BENCH_SEED);

// Benchmarks must return void; keep computed values observable so the work isn't discarded.
const sink: { value: unknown } = { value: 0 };

// Rotate through chunk coordinates so repeated iterations don't keep hitting the same noise caches
// (if any are added later) and so the fixture exercises more than one column pattern.
const COORDS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [64, 0],
  [-64, 32],
  [16, -48],
];

describe('world generation', () => {
  let call = 0;

  bench(
    'TerrainGen.populateChunk — 16×128×16 terrain, caves, ores, shores',
    () => {
      const [cx, cz] = COORDS[call++ % COORDS.length];
      const chunk = new Chunk(cx, cz);
      generator.populateChunk(chunk);
    },
    { time: 1500, warmupTime: 300 }
  );

  bench(
    'TerrainGen.getSurfaceHeight — 256-column sample',
    () => {
      const [cx, cz] = COORDS[call++ % COORDS.length];
      const baseX = cx * CHUNK_SIZE;
      const baseZ = cz * CHUNK_SIZE;
      let total = 0;
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          total += generator.getSurfaceHeight(baseX + lx, baseZ + lz);
        }
      }
      sink.value = total;
    },
    { time: 500, warmupTime: 200 }
  );

  bench(
    'TerrainGen.getSurfaceBiomeDefinition — 256-column sample',
    () => {
      const [cx, cz] = COORDS[call++ % COORDS.length];
      const baseX = cx * CHUNK_SIZE;
      const baseZ = cz * CHUNK_SIZE;
      let last = '';
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          last = generator.getSurfaceBiomeDefinition(baseX + lx, baseZ + lz).id;
        }
      }
      sink.value = last;
    },
    { time: 500, warmupTime: 200 }
  );
});
