import {
  meshJobTransfers,
  runMeshJob,
  type MeshJobRequest,
  type MeshJobResult,
} from './meshing/MeshJob';
import { createMeshSnapshotReader } from './meshing/MeshSnapshot';

// Avoid depending on Window or dedicated-worker ambient typings in the shared TS config.
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<MeshJobRequest>) => void) | null;
  postMessage: (message: MeshJobResult, transfer: Transferable[]) => void;
};

/** One scratch decoder per worker: halo volumes are reused across every job it handles. */
const reader = createMeshSnapshotReader();

workerScope.onmessage = (event): void => {
  const request = event.data;
  if (request.type !== 'mesh') return;

  const result = runMeshJob(request, reader);
  workerScope.postMessage(result, meshJobTransfers(result));
};
