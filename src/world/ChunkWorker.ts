import type { BiomeSize } from '../Biomes/BiomeSize';
import type { BiomeSelectionProfile } from '../Biomes/BiomeTypes';
import type { StructurePlacer } from '../Structures/StructurePlacer';
import { Chunk } from './Chunk';
import { TerrainGen } from './TerrainGen';

interface GenerateRequest extends BiomeSelectionProfile {
  type: 'generate';
  requestId: number;
  seed: number;
  biomeSize: BiomeSize;
  /** Only worlds with the `structures` mechanic enabled load the placer in this worker. */
  structuresEnabled: boolean;
  cx: number;
  cz: number;
}

interface GenerateResponse {
  type: 'generated';
  requestId: number;
  cx: number;
  cz: number;
  data: ArrayBuffer;
}

interface GenerateFailureResponse {
  type: 'failed';
  requestId: number;
  message: string;
}

// Avoid depending on Window or dedicated-worker ambient typings in the shared TS config.
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<GenerateRequest>) => void) | null;
  postMessage: (
    message: GenerateResponse | GenerateFailureResponse,
    transfer: Transferable[]
  ) => void;
};

const generators = new Map<string, TerrainGen>();

async function handleGenerate(request: GenerateRequest): Promise<void> {
  const generatorKey = [
    request.seed,
    request.biomeSize,
    request.enabledSurfaceBiomes.join(','),
    request.enabledCavernBiomes.join(','),
    request.structuresEnabled ? 'structures' : 'no-structures',
  ].join(':');
  let generator = generators.get(generatorKey);
  if (!generator) {
    const created = new TerrainGen(
      request.seed,
      undefined,
      undefined,
      request.biomeSize,
      request
    );
    if (request.structuresEnabled) {
      // Dynamic import keeps the feature out of disabled worlds' worker bundles' hot path;
      // the cache above reuses the loaded module for every later chunk.
      const { StructurePlacer: Placer } = await import('../Structures/StructurePlacer');
      const placer: StructurePlacer = new Placer(
        request.seed,
        (wx, wz) => created.getSurfaceHeight(wx, wz)
      );
      created.attachStructures(placer);
    }
    generator = created;
    generators.set(generatorKey, generator);
  }

  const chunk = new Chunk(request.cx, request.cz);
  generator.populateChunk(chunk);
  const data = chunk.data.buffer as ArrayBuffer;
  workerScope.postMessage(
    {
      type: 'generated',
      requestId: request.requestId,
      cx: request.cx,
      cz: request.cz,
      data,
    },
    [data]
  );
}

workerScope.onmessage = (event): void => {
  const request = event.data;
  if (request.type !== 'generate') return;
  handleGenerate(request).catch((error: unknown) => {
    // Async generation failures must reject the pending request explicitly; they no longer
    // surface through the worker's synchronous `error` event.
    workerScope.postMessage(
      {
        type: 'failed',
        requestId: request.requestId,
        message: error instanceof Error ? error.message : String(error),
      },
      []
    );
  });
};
