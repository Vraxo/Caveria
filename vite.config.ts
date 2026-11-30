import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs let the same build run over HTTP and Electron's file protocol.
  base: './',
  // Module workers (already requested via `type: 'module'`) need ES output so feature-gated
  // dynamic imports inside ChunkWorker can split into their own lazily loaded chunks.
  worker: {
    format: 'es',
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
