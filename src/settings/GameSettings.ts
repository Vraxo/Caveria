/**
 * Persisted game settings with safe per-setting defaults.
 * Stored in localStorage; missing or invalid values fall back to defaults.
 */

import { isTouchDevice } from '../core/DeviceCapabilities';
export { isTouchDevice } from '../core/DeviceCapabilities';

const STORAGE_KEY = 'caveria-settings-v1';

export interface GameSettings {
  /** Chunk render distance, in chunks (World.renderDistance). */
  chunkRenderDistance: number;
  /** Active texture pack folder id under `public/texture-packs/`. */
  texturePack: string;
  /** Optional post-processing, off by default. */
  shaders: boolean;
  /** Camera preference, independent of world saves. */
  thirdPerson: boolean;
  /** Optional local voxel-ray sunlight shadows. */
  rayTracing: boolean;
}

/** Supported slider range for chunk render distance. */
export const MIN_CHUNK_RENDER_DISTANCE = 4;
export const MAX_CHUNK_RENDER_DISTANCE = 16;

/** Desktop default chunk render distance — doubled from the original 5-chunk value. */
export const DEFAULT_CHUNK_RENDER_DISTANCE = 10;
/** Lower first-run render distance on touch devices to keep mobile chunk/draw-call load manageable. */
export const MOBILE_DEFAULT_CHUNK_RENDER_DISTANCE = 5;

/** Default built-in procedural texture pack id. */
export const DEFAULT_TEXTURE_PACK = 'default';

const DEFAULTS: GameSettings = {
  chunkRenderDistance: DEFAULT_CHUNK_RENDER_DISTANCE,
  texturePack: DEFAULT_TEXTURE_PACK,
  shaders: false,
  thirdPerson: false,
  rayTracing: false,
};

/** Touch-capable devices receive conservative first-run rendering defaults; saved user choices still win. */
function defaultChunkRenderDistance(): number {
  return isTouchDevice()
    ? MOBILE_DEFAULT_CHUNK_RENDER_DISTANCE
    : DEFAULT_CHUNK_RENDER_DISTANCE;
}

function normalizeChunkRenderDistance(value: unknown, fallback: number): number {
  const distance = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(distance) || distance < 1) return fallback;
  return Math.min(
    MAX_CHUNK_RENDER_DISTANCE,
    Math.max(MIN_CHUNK_RENDER_DISTANCE, Math.floor(distance))
  );
}

function normalizeTexturePack(value: unknown): string {
  if (typeof value !== 'string') return DEFAULTS.texturePack;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed === '.' || trimmed === '..') {
    return DEFAULTS.texturePack;
  }
  return trimmed;
}

export function readSettings(): GameSettings {
  const fallbackDistance = defaultChunkRenderDistance();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<GameSettings>) : {};
    return {
      chunkRenderDistance: normalizeChunkRenderDistance(saved.chunkRenderDistance, fallbackDistance),
      texturePack: normalizeTexturePack(saved.texturePack),
      shaders: saved.shaders === true,
      thirdPerson: saved.thirdPerson === true,
      rayTracing: saved.rayTracing === true,
    };
  } catch {
    return { chunkRenderDistance: fallbackDistance, texturePack: DEFAULTS.texturePack, shaders: false, thirdPerson: false, rayTracing: false };
  }
}

/** Merges partial settings with current ones, persists the result, and returns it. */
export function updateSettings(partial: Partial<GameSettings>): GameSettings {
  const current = readSettings();
  const next: GameSettings = {
    chunkRenderDistance: normalizeChunkRenderDistance(
      partial.chunkRenderDistance ?? current.chunkRenderDistance,
      current.chunkRenderDistance
    ),
    texturePack: normalizeTexturePack(partial.texturePack ?? current.texturePack),
    shaders: typeof partial.shaders === 'boolean' ? partial.shaders : current.shaders,
    thirdPerson: typeof partial.thirdPerson === 'boolean' ? partial.thirdPerson : current.thirdPerson,
    rayTracing: typeof partial.rayTracing === 'boolean' ? partial.rayTracing : current.rayTracing,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: settings keep their defaults for this session.
  }
  return next;
}
