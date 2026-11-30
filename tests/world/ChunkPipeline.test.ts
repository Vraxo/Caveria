import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChunkPipeline } from '../../src/world/ChunkPipeline';

interface WorkerMessage {
  type: string;
  requestId: number;
  cx: number;
  cz: number;
  data?: ArrayBuffer;
  [key: string]: unknown;
}

class FakeWorker {
  public static instances: FakeWorker[] = [];
  public readonly messages: WorkerMessage[] = [];
  private messageListener: ((event: MessageEvent<WorkerMessage>) => void) | null = null;

  public constructor() {
    FakeWorker.instances.push(this);
  }

  public addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    if (type === 'message') {
      this.messageListener = listener as (event: MessageEvent<WorkerMessage>) => void;
    }
  }

  public postMessage(message: WorkerMessage): void {
    this.messages.push(message);
  }

  public terminate(): void {}

  public respond(message: WorkerMessage): void {
    this.messageListener?.({ data: message } as MessageEvent<WorkerMessage>);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
});

describe('ChunkPipeline biome profile forwarding', () => {
  it('sends biome selections to workers and returns the generated chunk data', async () => {
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker);
    const pipeline = new ChunkPipeline(91, 'compact', {
      enabledSurfaceBiomes: ['Meadows'],
      enabledCavernBiomes: ['Dripstone Depths'],
    });
    const worker = FakeWorker.instances[0];
    const pending = pipeline.generate(-2, 4);
    const request = worker.messages[0];

    expect(request).toMatchObject({
      type: 'generate',
      seed: 91,
      biomeSize: 'compact',
      enabledSurfaceBiomes: ['Meadows'],
      enabledCavernBiomes: ['Dripstone Depths'],
      structuresEnabled: false,
      cx: -2,
      cz: 4,
    });

    const data = new Uint8Array([3, 7, 11]).buffer;
    worker.respond({
      type: 'generated',
      requestId: request.requestId,
      cx: -2,
      cz: 4,
      data,
    });

    await expect(pending).resolves.toEqual({
      cx: -2,
      cz: 4,
      data: new Uint8Array([3, 7, 11]),
    });
  });

  it('forwards the structures flag so workers load the placer only when enabled', () => {
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker);
    const pipeline = new ChunkPipeline(
      91,
      'compact',
      { enabledSurfaceBiomes: ['Meadows'], enabledCavernBiomes: ['Dripstone Depths'] },
      true
    );
    pipeline.generate(0, 0);

    expect(FakeWorker.instances[0].messages[0]).toMatchObject({ structuresEnabled: true });
  });
});
