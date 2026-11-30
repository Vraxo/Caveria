import { TileIndex } from '../../content/TileIndex';
import { TILE_SIZE } from './AtlasLayout';

/**
 * Loads block tile PNG files from a texture pack folder (or the export staging
 * folder `generated-textures/tiles/`). Returns only the tiles that actually
 * loaded; missing or unreadable files are skipped so procedural generation can
 * fall back per tile.
 */

/** Directory (relative to the app root) that holds exported tile PNGs. */
export const TILES_BASE_URL = 'generated-textures/tiles/';

/** Manifest filename inside each pack folder, listing every tile file. */
export const TILE_MANIFEST_FILENAME = 'tiles.json';

/**
 * Semantic tile name derived from the `TileIndex` enum key, e.g.
 * `TileIndex.CraftingTableTop` → `crafting_table_top`. This is the single
 * source of truth for on-disk filenames: renaming a tile means renaming the
 * enum key, not renumbering files.
 */
export function tileName(tile: TileIndex): string {
  const key = (TileIndex as unknown as Record<number, string>)[tile];
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** Stable PNG filename for a tile, e.g. `grass_top.png`, `stone.png`. */
export function tileFilename(tile: TileIndex): string {
  return `${tileName(tile)}.png`;
}

/**
 * Legacy numeric filename (`tile-003.png`) used before semantic names.
 * Kept so existing custom packs with numbered files keep loading; the loader
 * falls back to it when the semantic file is missing.
 */
export function legacyTileFilename(tile: TileIndex): string {
  return `tile-${String(tile).padStart(3, '0')}.png`;
}

/** Relative URL of the PNG file for a tile. */
export function tileFileUrl(tile: TileIndex): string {
  return TILES_BASE_URL + tileFilename(tile);
}

/** One entry in a pack folder's `tiles.json` manifest. */
export interface TileManifestEntry {
  /** PNG filename in the pack folder, e.g. `grass_top.png`. */
  readonly file: string;
  /** `TileIndex` enum key, e.g. `GrassTop`. */
  readonly tile: string;
  /** `TileIndex` numeric value (atlas slot). */
  readonly index: number;
}

/** Shape of each pack folder's `tiles.json`. */
export interface TileManifest {
  readonly pack: string;
  readonly tiles: readonly TileManifestEntry[];
}

/**
 * Builds the expected `tiles.json` contents for a pack from `TileIndex`.
 * Checked-in manifests must match this exactly; `TileAssets.test.ts`
 * enforces it so the manifest can never drift from the enum or the folder.
 */
export function buildTileManifest(packId: string): TileManifest {
  const tileValues = Object.values(TileIndex).filter(
    (value): value is TileIndex => typeof value === 'number'
  );
  const tiles = tileValues
    .map((tile) => ({
      file: tileFilename(tile),
      tile: (TileIndex as unknown as Record<number, string>)[tile],
      index: tile,
    }))
    .sort((a, b) => a.index - b.index);
  return { pack: packId, tiles };
}

function loadTileImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load tile image: ${url}`));
    image.src = url;
  });
}

function imageToCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || TILE_SIZE;
  canvas.height = image.naturalHeight || TILE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Failed to acquire 2D canvas context for loaded tile');
  context.drawImage(image, 0, 0);
  return canvas;
}

async function loadTileWithFallback(
  baseUrl: string,
  tile: TileIndex
): Promise<HTMLCanvasElement> {
  try {
    return imageToCanvas(await loadTileImage(baseUrl + tileFilename(tile)));
  } catch {
    // Fall back to the legacy numbered filename for older custom packs.
    return imageToCanvas(await loadTileImage(baseUrl + legacyTileFilename(tile)));
  }
}

export type TileLoadProgress = (completed: number, total: number) => void;

export async function loadTileCanvases(
  baseUrl: string = TILES_BASE_URL,
  tileIndices?: readonly TileIndex[],
  onProgress?: TileLoadProgress
): Promise<Map<TileIndex, HTMLCanvasElement>> {
  const tiles = new Map<TileIndex, HTMLCanvasElement>();
  const tileValues =
    tileIndices ??
    Object.values(TileIndex).filter((value): value is TileIndex => typeof value === 'number');
  let completed = 0;
  await Promise.all(
    tileValues.map(async (tile) => {
      try {
        tiles.set(tile, await loadTileWithFallback(baseUrl, tile));
      } catch {
        // Missing file: generation falls back for this tile.
      } finally {
        completed++;
        onProgress?.(completed, tileValues.length);
      }
    })
  );
  return tiles;
}
