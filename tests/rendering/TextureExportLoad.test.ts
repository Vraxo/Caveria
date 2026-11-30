import { afterEach, describe, expect, it, vi } from 'vitest';
import { TileIndex } from '../../src/content/TileIndex';
import {
  buildTileManifest,
  legacyTileFilename,
  loadTileCanvases,
  tileFilename,
  tileFileUrl,
  tileName,
} from '../../src/rendering/textures/TextureLoad';

class FakeImage {
  public naturalWidth = 16;
  public naturalHeight = 16;
  public onload: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  private _src = '';
  public set src(value: string) {
    this._src = value;
    queueMicrotask(() => this.onload?.());
  }
  public get src(): string {
    return this._src;
  }
}

class RecordingImage {
  public static requestedUrls: string[] = [];
  public naturalWidth = 16;
  public naturalHeight = 16;
  public onload: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  private _src = '';
  public set src(value: string) {
    this._src = value;
    RecordingImage.requestedUrls.push(value);
    queueMicrotask(() => this.onload?.());
  }
  public get src(): string {
    return this._src;
  }
}

/** Image that only loads legacy numbered filenames, simulating an old custom pack. */
class LegacyOnlyImage {
  public naturalWidth = 16;
  public naturalHeight = 16;
  public onload: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  private _src = '';
  public set src(value: string) {
    this._src = value;
    queueMicrotask(() => {
      if (value.includes('tile-')) this.onload?.();
      else this.onerror?.();
    });
  }
  public get src(): string {
    return this._src;
  }
}

describe('generated tile files', () => {
  afterEach(() => {
    RecordingImage.requestedUrls = [];
    vi.unstubAllGlobals();
  });

  it('derives semantic filenames and URLs from TileIndex', () => {
    expect(tileName(TileIndex.GrassTop)).toBe('grass_top');
    expect(tileName(TileIndex.CraftingTableTop)).toBe('crafting_table_top');
    expect(tileName(TileIndex.LitFurnaceSide)).toBe('lit_furnace_side');
    expect(tileName(TileIndex.BerryBushMature)).toBe('berry_bush_mature');
    expect(tileFilename(TileIndex.Sand)).toBe('sand.png');
    expect(tileFilename(TileIndex.GrassTop)).toBe('grass_top.png');
    expect(tileFilename(TileIndex.Stone)).toBe('stone.png');
    expect(tileFileUrl(TileIndex.Stone)).toBe('generated-textures/tiles/stone.png');
  });

  it('keeps legacy numbered filenames for backward compatibility', () => {
    expect(legacyTileFilename(TileIndex.Sand)).toBe('tile-005.png');
    expect(legacyTileFilename(TileIndex.GrassTop)).toBe('tile-000.png');
    expect(legacyTileFilename(TileIndex.Stone)).toBe('tile-003.png');
  });

  it('builds a manifest covering every tile exactly once, ordered by index', () => {
    const manifest = buildTileManifest('default');
    const tileValues = Object.values(TileIndex).filter(
      (value): value is TileIndex => typeof value === 'number'
    );
    expect(manifest.pack).toBe('default');
    expect(manifest.tiles).toHaveLength(tileValues.length);
    expect(manifest.tiles[0]).toEqual({ file: 'grass_top.png', tile: 'GrassTop', index: 0 });
    expect(manifest.tiles[3]).toEqual({ file: 'stone.png', tile: 'Stone', index: 3 });
    expect(manifest.tiles.at(-1)).toEqual({
      file: 'enchanting_table_side.png',
      tile: 'EnchantingTableSide',
      index: 52,
    });
    const indices = manifest.tiles.map((entry) => entry.index);
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    expect(new Set(indices).size).toBe(indices.length);
    expect(new Set(manifest.tiles.map((entry) => entry.file)).size).toBe(indices.length);
  });

  it('requests the semantic filename first when loading tiles', async () => {
    vi.stubGlobal('Image', RecordingImage);
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
      })),
    });

    const tiles = await loadTileCanvases('texture-packs/test/', [TileIndex.GrassTop]);

    expect(tiles.has(TileIndex.GrassTop)).toBe(true);
    expect(RecordingImage.requestedUrls).toEqual(['texture-packs/test/grass_top.png']);
  });

  it('falls back to the legacy numbered filename when the semantic file is missing', async () => {
    vi.stubGlobal('Image', LegacyOnlyImage);
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
      })),
    });

    const tiles = await loadTileCanvases('texture-packs/legacy/', [TileIndex.Stone]);

    expect(tiles.has(TileIndex.Stone)).toBe(true);
    expect(tiles.get(TileIndex.Stone)!.width).toBe(16);
  });

  it('loads tile canvases when files are present and skips missing ones', async () => {
    const drawImage = vi.fn();
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage }),
      })),
    });

    const tiles = await loadTileCanvases();

    expect(tiles.has(TileIndex.Sand)).toBe(true);
    expect(tiles.get(TileIndex.Sand)!.width).toBe(16);
    expect(drawImage).toHaveBeenCalled();
  });

  it('returns an empty map when files are missing', async () => {
    // No Image global in this environment, so every tile load fails and is skipped.
    const tiles = await loadTileCanvases();
    expect(tiles.size).toBe(0);
  });

  it('reports each tile as complete even when its image is missing', async () => {
    vi.stubGlobal('Image', undefined);
    const progress: Array<[number, number]> = [];
    const tiles = await loadTileCanvases(
      'texture-packs/test/',
      [TileIndex.GrassTop, TileIndex.Stone],
      (completed, total) => progress.push([completed, total])
    );

    expect(tiles.size).toBe(0);
    expect(progress).toEqual([[1, 2], [2, 2]]);
  });
});
