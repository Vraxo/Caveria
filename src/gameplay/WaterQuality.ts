import { World } from '../world/World';

export type WaterQuality = 'fresh' | 'murky' | 'tainted';

/** Deterministic water quality from biome, depth, and coordinates; no per-block save data. */
export function getWaterQuality(world: World, x: number, y: number, z: number): WaterQuality {
  const wx = Math.floor(x);
  const wy = Math.floor(y);
  const wz = Math.floor(z);
  const surface = world.terrainGen.getSurfaceHeight(wx, wz);
  const biome = world.terrainGen.getSurfaceBiomeDefinition(wx, wz, surface);
  return classifyWaterQuality(wx, wy, wz, surface, biome.surfaceWater === 'fresh');
}

/** Batch mesh sampling reuses biome and terrain calculations for each horizontal column. */
export function createWaterQualitySampler(world: World): (x: number, y: number, z: number) => WaterQuality {
  const columns = new Map<string, { surface: number; fresh: boolean }>();
  return (x, y, z) => {
    const wx = Math.floor(x), wy = Math.floor(y), wz = Math.floor(z);
    const key = `${wx},${wz}`;
    let column = columns.get(key);
    if (!column) {
      const surface = world.terrainGen.getSurfaceHeight(wx, wz);
      const biome = world.terrainGen.getSurfaceBiomeDefinition(wx, wz, surface);
      column = { surface, fresh: biome.surfaceWater === 'fresh' };
      columns.set(key, column);
    }
    return classifyWaterQuality(wx, wy, wz, column.surface, column.fresh);
  };
}

function classifyWaterQuality(x: number, y: number, z: number, surface: number, fresh: boolean): WaterQuality {
  const hash = coordinateHash(x, y, z);
  if (y >= surface - 3) {
    if (fresh) return 'fresh';
    return hash % 5 === 0 ? 'murky' : 'fresh';
  }
  if (y < 24 || hash % 7 === 0) return 'tainted';
  return 'murky';
}

function coordinateHash(x: number, y: number, z: number): number {
  let value = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  value ^= value >>> 13;
  return Math.abs(Math.imul(value, 1274126177));
}
