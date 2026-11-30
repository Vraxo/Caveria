import { STRUCTURE_CELL_SIZE, type StructurePlacer } from '../Structures/StructurePlacer';

export interface VaultSite {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Finds the nearest buried-vault interior center within `maxDistance` blocks
 * (3D) of the player by scanning the structure grid cells that overlap the
 * search radius. Returns null when structures are unavailable or no vault is
 * close enough — boss encounters anchor exclusively to these sealed rooms.
 */
export function findNearestVaultSite(
  placer: StructurePlacer | null,
  centerX: number,
  centerY: number,
  centerZ: number,
  maxDistance: number
): VaultSite | null {
  if (!placer || maxDistance <= 0) return null;
  const cellRadius = Math.ceil(maxDistance / STRUCTURE_CELL_SIZE) + 1;
  const centerCellX = Math.floor(centerX / STRUCTURE_CELL_SIZE);
  const centerCellZ = Math.floor(centerZ / STRUCTURE_CELL_SIZE);

  let best: VaultSite | null = null;
  let bestDistanceSq = maxDistance * maxDistance;
  for (let cellZ = centerCellZ - cellRadius; cellZ <= centerCellZ + cellRadius; cellZ++) {
    for (let cellX = centerCellX - cellRadius; cellX <= centerCellX + cellRadius; cellX++) {
      const site = placer.vaultSite(cellX, cellZ);
      if (!site) continue;
      const dx = site.x - centerX;
      const dy = site.y - centerY;
      const dz = site.z - centerZ;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      if (distanceSq > bestDistanceSq) continue;
      bestDistanceSq = distanceSq;
      best = site;
    }
  }
  return best;
}
