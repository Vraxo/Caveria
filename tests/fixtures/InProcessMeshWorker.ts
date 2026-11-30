import type { MeshWorkerLike } from '../../src/world/MeshPipeline';
import {
  runMeshJob,
  type MeshJobRequest,
  type MeshJobResult,
} from '../../src/world/meshing/MeshJob';
import { createMeshSnapshotReader } from '../../src/world/meshing/MeshSnapshot';

/**
 * Worker stand-in that meshes in-process. It runs the same `runMeshJob` the real worker runs, so a
 * test through this fake exercises the snapshot format, the result encoding, and the pipeline
 * bookkeeping — everything except the thread boundary itself.
 */
export class InProcessMeshWorker implements MeshWorkerLike {
  public readonly requests: MeshJobRequest[] = [];
  public failNext = false;
  public terminated = false;
  /** Hold results so a test can edit the chunk while its job is in flight. */
  public deferResponses = false;

  private readonly deferred: Array<() => void> = [];

  private readonly reader = createMeshSnapshotReader();
  private readonly messageListeners: Array<(event: MessageEvent<MeshJobResult>) => void> = [];
  private readonly errorListeners: Array<(event: ErrorEvent) => void> = [];

  public postMessage(message: MeshJobRequest): void {
    this.requests.push(message);

    if (this.failNext) {
      this.failNext = false;
      for (const listener of this.errorListeners) {
        listener({ message: 'mesh worker exploded' } as ErrorEvent);
      }
      return;
    }

    const result = runMeshJob(message, this.reader);
    const deliver = (): void => {
      // Real workers deliver messages asynchronously; keep that ordering so callers cannot depend
      // on a synchronous response.
      queueMicrotask(() => {
        if (this.terminated) return;
        for (const listener of this.messageListeners) {
          listener({ data: result } as MessageEvent<MeshJobResult>);
        }
      });
    };

    if (this.deferResponses) {
      this.deferred.push(deliver);
      return;
    }
    deliver();
  }

  /** Delivers everything held back while `deferResponses` was set. */
  public release(): void {
    const held = this.deferred.splice(0, this.deferred.length);
    for (const deliver of held) deliver();
  }

  public addEventListener(type: 'message', listener: (event: MessageEvent<MeshJobResult>) => void): void;
  public addEventListener(type: 'error', listener: (event: ErrorEvent) => void): void;
  public addEventListener(
    type: 'message' | 'error',
    listener: ((event: MessageEvent<MeshJobResult>) => void) | ((event: ErrorEvent) => void)
  ): void {
    if (type === 'message') {
      this.messageListeners.push(listener as (event: MessageEvent<MeshJobResult>) => void);
      return;
    }
    this.errorListeners.push(listener as (event: ErrorEvent) => void);
  }

  public terminate(): void {
    this.terminated = true;
  }
}
