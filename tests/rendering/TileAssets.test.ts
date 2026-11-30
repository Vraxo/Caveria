import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { TileIndex } from '../../src/content/TileIndex';
import {
  buildTileManifest,
  TILE_MANIFEST_FILENAME,
  tileFilename,
  type TileManifest,
} from '../../src/rendering/textures/TextureLoad';

/**
 * Asset integrity for the checked-in tile PNGs. The semantic filenames are
 * derived from `TileIndex`, so these tests fail if a file is renamed, swapped,
 * blanked, or if a pack's `tiles.json` drifts from the enum — the failure
 * modes that numbered filenames made invisible.
 */

const PACK_DIRS: ReadonlyArray<{ packId: string; dir: string }> = [
  { packId: 'default', dir: 'public/texture-packs/default' },
  { packId: 'ocd', dir: 'public/texture-packs/ocd' },
  { packId: 'generated', dir: 'public/generated-textures/tiles' },
];

/** Tiles that are sprites with a transparent background. */
const TRANSPARENT_TILES: readonly TileIndex[] = [
  TileIndex.OakLeaves,
  TileIndex.Glass,
  TileIndex.Torch,
  TileIndex.SpruceLeaves,
  TileIndex.CaveShroom,
  TileIndex.DripstoneSpike,
  TileIndex.CaveVine,
  TileIndex.BerrySprout,
  TileIndex.BerryBush,
  TileIndex.BerryBushMature,
  TileIndex.ShroomSprout,
  TileIndex.ShroomGrowing,
  TileIndex.Campfire,
  TileIndex.LitCampfire,
];

interface DecodedPng {
  width: number;
  height: number;
  /** RGBA bytes, row-major, `width * height * 4` long. */
  pixels: Buffer;
  uniqueColors: number;
  hasTransparentPixel: boolean;
  hasSemiTransparentPixel: boolean;
  allOpaque: boolean;
  /** Mean RGB over pixels with alpha > 10. */
  averageOpaque: [number, number, number];
}

/** Minimal decoder for the 8-bit RGBA PNGs used in this repo (no external deps). */
function decodePng(buf: Buffer): DecodedPng {
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  expect(buf[24]).toBe(8); // bit depth
  expect(buf[25]).toBe(6); // color type: RGBA

  let offset = 8;
  const idatChunks: Buffer[] = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    if (type === 'IDAT') idatChunks.push(buf.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));

  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(width * height * bpp);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    row.copy(out);
    if (filter === 1) {
      for (let i = bpp; i < stride; i++) out[i] = (out[i] + out[i - bpp]) & 0xff;
    } else if (filter === 2) {
      if (y > 0) {
        const prev = pixels.subarray((y - 1) * stride, y * stride);
        for (let i = 0; i < stride; i++) out[i] = (out[i] + prev[i]) & 0xff;
      }
    } else if (filter === 3) {
      for (let i = 0; i < stride; i++) {
        const left = i >= bpp ? out[i - bpp] : 0;
        const up = y > 0 ? pixels[(y - 1) * stride + i] : 0;
        out[i] = (out[i] + ((left + up) >> 1)) & 0xff;
      }
    } else if (filter === 4) {
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? out[i - bpp] : 0;
        const b = y > 0 ? pixels[(y - 1) * stride + i] : 0;
        const c = y > 0 && i >= bpp ? pixels[(y - 1) * stride + i - bpp] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        out[i] = (out[i] + predictor) & 0xff;
      }
    } else {
      expect(filter).toBe(0);
    }
  }

  const colors = new Set<string>();
  let transparent = 0;
  let semiTransparent = 0;
  let opaqueCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`);
    const alpha = pixels[i + 3];
    if (alpha === 0) transparent++;
    else if (alpha < 255) semiTransparent++;
    if (alpha > 10) {
      sumR += pixels[i];
      sumG += pixels[i + 1];
      sumB += pixels[i + 2];
      opaqueCount++;
    }
  }
  return {
    width,
    height,
    pixels,
    uniqueColors: colors.size,
    hasTransparentPixel: transparent > 0,
    hasSemiTransparentPixel: semiTransparent > 0,
    allOpaque: transparent === 0 && semiTransparent === 0,
    averageOpaque: opaqueCount
      ? [sumR / opaqueCount, sumG / opaqueCount, sumB / opaqueCount]
      : [0, 0, 0],
  };
}

describe('tile assets', () => {
  for (const { packId, dir } of PACK_DIRS) {
    describe(packId, () => {
      const packDir = path.resolve(process.cwd(), dir);

      it('tiles.json matches TileIndex exactly', () => {
        const manifestPath = path.join(packDir, TILE_MANIFEST_FILENAME);
        expect(fs.existsSync(manifestPath), `missing ${dir}/${TILE_MANIFEST_FILENAME}`).toBe(true);
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as TileManifest;
        expect(manifest).toEqual(buildTileManifest(packId));
      });

      it('folder contains exactly the manifest PNGs, with no legacy numbered files', () => {
        const manifest = JSON.parse(
          fs.readFileSync(path.join(packDir, TILE_MANIFEST_FILENAME), 'utf8')
        ) as TileManifest;
        const onDisk = fs
          .readdirSync(packDir)
          .filter((name) => name.endsWith('.png'))
          .sort();
        expect(onDisk).toEqual(manifest.tiles.map((entry) => entry.file).sort());
        expect(onDisk.filter((name) => /^tile-\d+\.png$/.test(name))).toEqual([]);
      });

      it('every tile is a non-blank 16x16 PNG', () => {
        for (const entry of buildTileManifest(packId).tiles) {
          const filePath = path.join(packDir, entry.file);
          expect(fs.existsSync(filePath), `missing ${packId}/${entry.file}`).toBe(true);
          const decoded = decodePng(fs.readFileSync(filePath));
          expect(decoded.width, entry.file).toBe(16);
          expect(decoded.height, entry.file).toBe(16);
          // A blank or solid placeholder would have a single color.
          expect(decoded.uniqueColors, `${entry.file} looks blank`).toBeGreaterThan(1);
        }
      });

      it('sprite tiles have transparency and solid tiles are opaque', () => {
        for (const tile of TRANSPARENT_TILES) {
          const decoded = decodePng(fs.readFileSync(path.join(packDir, tileFilename(tile))));
          expect(decoded.hasTransparentPixel, `${tileFilename(tile)} should have transparency`).toBe(
            true
          );
        }
        for (const tile of [TileIndex.GrassTop, TileIndex.Stone, TileIndex.Dirt, TileIndex.Sand]) {
          const decoded = decodePng(fs.readFileSync(path.join(packDir, tileFilename(tile))));
          expect(decoded.allOpaque, `${tileFilename(tile)} should be fully opaque`).toBe(true);
        }
        const water = decodePng(fs.readFileSync(path.join(packDir, tileFilename(TileIndex.Water))));
        expect(water.hasSemiTransparentPixel, 'water.png should be semi-transparent').toBe(true);
        expect(water.hasTransparentPixel, 'water.png should not be fully transparent').toBe(false);
      });

      it('key tiles have the expected dominant colors (catches swapped files)', () => {
        const average = (tile: TileIndex): [number, number, number] =>
          decodePng(fs.readFileSync(path.join(packDir, tileFilename(tile)))).averageOpaque;

        const [grassR, grassG, grassB] = average(TileIndex.GrassTop);
        expect(grassG).toBeGreaterThan(grassR);
        expect(grassG).toBeGreaterThan(grassB);

        const [waterR, waterG, waterB] = average(TileIndex.Water);
        expect(waterB).toBeGreaterThan(waterR);
        expect(waterB).toBeGreaterThan(waterG);

        const [snowR, snowG, snowB] = average(TileIndex.SnowTop);
        expect(snowR).toBeGreaterThan(200);
        expect(snowG).toBeGreaterThan(200);
        expect(snowB).toBeGreaterThan(200);

        const [stoneR, stoneG, stoneB] = average(TileIndex.Stone);
        expect(Math.max(stoneR, stoneG, stoneB) - Math.min(stoneR, stoneG, stoneB)).toBeLessThan(24);

        const [sandR, sandG, sandB] = average(TileIndex.Sand);
        expect(sandR).toBeGreaterThan(180);
        expect(sandG).toBeGreaterThan(160);
        expect(sandB).toBeLessThan(sandR);

        const [dirtR, dirtG, dirtB] = average(TileIndex.Dirt);
        expect(dirtR).toBeGreaterThan(dirtG);
        expect(dirtG).toBeGreaterThan(dirtB);
      });
    });
  }
});
