import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CHUNK_RENDER_DISTANCE,
  DEFAULT_TEXTURE_PACK,
  MAX_CHUNK_RENDER_DISTANCE,
  MIN_CHUNK_RENDER_DISTANCE,
  MOBILE_DEFAULT_CHUNK_RENDER_DISTANCE,
  isTouchDevice,
  readSettings,
  updateSettings,
} from '../../src/settings/GameSettings';

describe('GameSettings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubLocalStorage(): Map<string, string> {
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => void store.set(key, value),
    });
    return store;
  }

  it('defaults the chunk render distance and texture pack when nothing is stored', () => {
    stubLocalStorage();
    expect(readSettings().chunkRenderDistance).toBe(DEFAULT_CHUNK_RENDER_DISTANCE);
    expect(readSettings().texturePack).toBe(DEFAULT_TEXTURE_PACK);
    expect(DEFAULT_CHUNK_RENDER_DISTANCE).toBeGreaterThan(5); // doubled from the old 5
  });

  it('keeps shaders opt-in, validates stored values, and preserves the choice across updates', () => {
    const store = stubLocalStorage();
    expect(readSettings().shaders).toBe(false);
    store.set('caveria-settings-v1', JSON.stringify({ shaders: 'true' }));
    expect(readSettings().shaders).toBe(false);
    updateSettings({ shaders: true });
    updateSettings({ chunkRenderDistance: 8 });
    expect(readSettings().shaders).toBe(true);
    updateSettings({ shaders: false });
    expect(readSettings().shaders).toBe(false);
  });

  it('keeps voxel ray shadows independently opt-in and persisted', () => {
    const store = stubLocalStorage();
    expect(readSettings().rayTracing).toBe(false);
    store.set('caveria-settings-v1', JSON.stringify({ rayTracing: 'true' }));
    expect(readSettings().rayTracing).toBe(false);
    updateSettings({ rayTracing: true });
    updateSettings({ shaders: false });
    expect(readSettings().rayTracing).toBe(true);
    expect(readSettings().shaders).toBe(false);
  });

  it('defaults to first person and persists third-person preference', () => {
    const store = stubLocalStorage();
    expect(readSettings().thirdPerson).toBe(false);
    store.set('caveria-settings-v1', JSON.stringify({ thirdPerson: 'true' }));
    expect(readSettings().thirdPerson).toBe(false);
    updateSettings({ thirdPerson: true });
    updateSettings({ shaders: true });
    expect(readSettings().thirdPerson).toBe(true);
    updateSettings({ thirdPerson: false });
    expect(readSettings().thirdPerson).toBe(false);
  });

  it('uses a lower first-run render distance on touch devices but honors saved choices', () => {
    const store = stubLocalStorage();
    vi.stubGlobal('navigator', { maxTouchPoints: 5 });

    expect(isTouchDevice()).toBe(true);
    expect(readSettings().chunkRenderDistance).toBe(MOBILE_DEFAULT_CHUNK_RENDER_DISTANCE);

    store.set(
      'caveria-settings-v1',
      JSON.stringify({ chunkRenderDistance: 12, texturePack: DEFAULT_TEXTURE_PACK })
    );
    expect(readSettings().chunkRenderDistance).toBe(12);
  });

  it('persists updated settings and reads them back', () => {
    const store = stubLocalStorage();
    const settings = updateSettings({ chunkRenderDistance: 12, texturePack: 'ocd' });
    expect(settings.chunkRenderDistance).toBe(12);
    expect(settings.texturePack).toBe('ocd');
    expect(readSettings().chunkRenderDistance).toBe(12);
    expect(readSettings().texturePack).toBe('ocd');
    expect(store.size).toBeGreaterThan(0);
  });

  it('clamps render distance to the supported slider range', () => {
    stubLocalStorage();

    expect(updateSettings({ chunkRenderDistance: MIN_CHUNK_RENDER_DISTANCE - 1 }).chunkRenderDistance)
      .toBe(MIN_CHUNK_RENDER_DISTANCE);
    expect(updateSettings({ chunkRenderDistance: MAX_CHUNK_RENDER_DISTANCE + 1 }).chunkRenderDistance)
      .toBe(MAX_CHUNK_RENDER_DISTANCE);
  });

  it('falls back to defaults for invalid stored values', () => {
    const store = stubLocalStorage();
    store.set(
      'caveria-settings-v1',
      JSON.stringify({ chunkRenderDistance: -3, texturePack: '../bad' })
    );
    expect(readSettings().chunkRenderDistance).toBe(DEFAULT_CHUNK_RENDER_DISTANCE);
    expect(readSettings().texturePack).toBe(DEFAULT_TEXTURE_PACK);
  });

  it('keeps defaults when storage is unavailable', () => {
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    expect(readSettings().chunkRenderDistance).toBe(DEFAULT_CHUNK_RENDER_DISTANCE);
  });
});
