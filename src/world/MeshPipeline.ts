import type { MeshData } from './meshing/GeometryBuilder';
import { deserializeMeshData, type MeshJobRequest, type MeshJobResult } from './meshing/MeshJob';
import {
  createMeshSnapshotBuffers,
  writeMeshSnapshot,
  type MeshSnapshotBuffers,
  type MeshSnapshotNeighborLookup,
  type MeshSnapshotSource,
} from './meshing/MeshSnapshot';

/** The subset of `Worker` this pipeline needs, so tests can supply an in-process fake. */
export interface MeshWorkerLike {
  postMessage(message: MeshJobRequest, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<MeshJobResult>) => void): void;
  addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  terminate(): void;
}

export interface MeshPipelineOptions {
  /** Overrides worker construction; tests pass a fake that meshes in-process. */
  createWorker?: () => MeshWorkerLike;
  poolSize?: number;
}

export interface MeshedChunk {
  readonly cx: number;
  readonly cz: number;
  readonly opaque: MeshData | null;
  readonly water: MeshData | null;
}

interface WorkerSlot {
  worker: MeshWorkerLike;
  inFlight: number;
}

interface PendingJob {
  workerIndex: number;
  resolve: (result: MeshedChunk) => void;
  reject: (reason: unknown) => void;
}

function defaultWorkerFactory(): (() => MeshWorkerLike) | null {
  if (typeof Worker === 'undefined') return null;
  return () => new Worker(new URL('./MeshWorker.ts', import.meta.url), { type: 'module' });
}

function defaultPoolSize(): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 4;
  // Terrain generation already claims up to `cores - 1` workers; keep meshing inside the budget
  // and leave the main thread a core for rendering.
  return Math.max(1, Math.min(3, cores - 2));
}

/**
 * Runs chunk meshing on a small worker pool.
 *
 * `buildChunkMeshData` costs ~4.9 ms per chunk, which cannot fit inside `World`'s 3.5 ms streaming
 * budget however it is sliced — a single chunk is indivisible work. Moving it off-thread turns the
 * per-chunk main-thread cost into a snapshot copy (~83 KB) plus a geometry upload.
 */
export class MeshPipeline {
  /** True when at least one worker was created and can take jobs. */
  public readonly supported: boolean;
  public get failed(): boolean {
    return this.didFail;
  }
  public get inFlight(): number {
    return this.pending.size;
  }
  public get canAccept(): boolean {
    return this.slots.length > 0 && this.pending.size < this.slots.length * 2;
  }

  private readonly slots: WorkerSlot[] = [];
  private readonly pending = new Map<number, PendingJob>();
  private readonly freeBuffers: MeshSnapshotBuffers[] = [];
  private nextRequestId = 1;
  private didFail = false;

  constructor(options: MeshPipelineOptions = {}) {
    const createWorker = options.createWorker ?? defaultWorkerFactory();
    if (!createWorker) {
      this.supported = false;
      return;
    }

    const poolSize = Math.max(1, options.poolSize ?? defaultPoolSize());
    for (let i = 0; i < poolSize; i++) {
      let worker: MeshWorkerLike;
      try {
        worker = createWorker();
      } catch (error) {
        if (this.slots.length === 0) {
          console.warn('[Caveria] Mesh worker unavailable; meshing on the main thread.', error);
        }
        break;
      }
      this.attachWorker(worker);
    }

    this.supported = this.slots.length > 0;
  }

  /**
   * Snapshots a chunk and queues it. The caller keeps the old mesh until the promise resolves, so a
   * rebuild never leaves a hole in the world.
   */
  public submit(
    chunk: MeshSnapshotSource,
    getNeighbor: MeshSnapshotNeighborLookup
  ): Promise<MeshedChunk> {
    if (this.slots.length === 0) return Promise.reject(new Error('Mesh worker is unavailable'));

    let bestIndex = 0;
    let bestLoad = this.slots[0].inFlight;
    for (let i = 1; i < this.slots.length; i++) {
      if (this.slots[i].inFlight < bestLoad) {
        bestLoad = this.slots[i].inFlight;
        bestIndex = i;
      }
    }

    const slot = this.slots[bestIndex];
    const buffers = this.freeBuffers.pop() ?? createMeshSnapshotBuffers();
    const mask = writeMeshSnapshot(buffers, chunk, getNeighbor);
    const requestId = this.nextRequestId++;
    slot.inFlight++;

    return new Promise<MeshedChunk>((resolve, reject) => {
      this.pending.set(requestId, { workerIndex: bestIndex, resolve, reject });
      try {
        slot.worker.postMessage(
          {
            type: 'mesh',
            requestId,
            cx: chunk.cx,
            cz: chunk.cz,
            maxNonAirY: chunk.maxNonAirY,
            mask,
            own: buffers.own,
            halo: buffers.halo,
          },
          [buffers.own, buffers.halo]
        );
      } catch (error) {
        this.pending.delete(requestId);
        slot.inFlight = Math.max(0, slot.inFlight - 1);
        reject(error);
      }
    });
  }

  private attachWorker(worker: MeshWorkerLike): void {
    const slot: WorkerSlot = { worker, inFlight: 0 };

    worker.addEventListener('message', (event) => {
      const response = event.data;
      if (!response || response.type !== 'meshed') return;
      const job = this.pending.get(response.requestId);
      if (!job) return;

      this.pending.delete(response.requestId);
      slot.inFlight = Math.max(0, slot.inFlight - 1);
      this.freeBuffers.push({ own: response.own, halo: response.halo });
      job.resolve({
        cx: response.cx,
        cz: response.cz,
        opaque: deserializeMeshData(response.opaque),
        water: deserializeMeshData(response.water),
      });
    });

    worker.addEventListener('error', (event) => {
      this.didFail = true;
      console.warn('[Caveria] Mesh worker failed; meshing on the main thread.', event.message);
      for (const [id, job] of this.pending) {
        if (job.workerIndex !== this.slots.indexOf(slot)) continue;
        this.pending.delete(id);
        job.reject(new Error(event.message));
      }
      worker.terminate();
      const index = this.slots.indexOf(slot);
      if (index !== -1) this.slots.splice(index, 1);
    });

    this.slots.push(slot);
  }
}
