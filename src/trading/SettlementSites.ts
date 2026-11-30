import { STRUCTURE_CELL_SIZE, type StructurePlacer } from '../Structures/StructurePlacer';

export interface SettlementSite {
  readonly x: number;
  readonly z: number;
}

/**
 * Finds the nearest surface-ruin footprint center within `maxDistance` blocks
 * of `(centerX, centerZ)` by scanning the structure grid cells that overlap
 * the search radius. Returns null when structures are unavailable or no ruin
 * is close enough — wanderer settlements anchor exclusively to these sites.
 */
export function findNearestRuinSite(
  placer: StructurePlacer | null,
  centerX: number,
  centerZ: number,
  maxDistance: number
): SettlementSite | null {
  if (!placer || maxDistance <= 0) return null;
  const cellRadius = Math.ceil(maxDistance / STRUCTURE_CELL_SIZE) + 1;
  const centerCellX = Math.floor(centerX / STRUCTURE_CELL_SIZE);
  const centerCellZ = Math.floor(centerZ / STRUCTURE_CELL_SIZE);

  let best: SettlementSite | null = null;
  let bestDistanceSq = maxDistance * maxDistance;
  for (let cellZ = centerCellZ - cellRadius; cellZ <= centerCellZ + cellRadius; cellZ++) {
    for (let cellX = centerCellX - cellRadius; cellX <= centerCellX + cellRadius; cellX++) {
      const site = placer.surfaceRuinSite(cellX, cellZ);
      if (!site) continue;
      const dx = site.x - centerX;
      const dz = site.z - centerZ;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq > bestDistanceSq) continue;
      bestDistanceSq = distanceSq;
      best = site;
    }
  }
  return best;
}
