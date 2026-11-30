import { describe, expect, it } from 'vitest';
import { StructurePlacer } from '../../src/Structures/StructurePlacer';
import { findNearestRuinSite } from '../../src/trading/SettlementSites';

/** Flat ground so site rolls depend only on the seed. */
const FLAT_GROUND = 50;

function makePlacer(seed: number): StructurePlacer {
  return new StructurePlacer(seed, () => FLAT_GROUND);
}

/** Scans the grid cells around the origin for a cell with/without a surface ruin. */
function findCell(
  placer: StructurePlacer,
  wantsRuin: boolean,
  range = 12
): { cellX: number; cellZ: number } | null {
  for (let cellZ = -range; cellZ <= range; cellZ++) {
    for (let cellX = -range; cellX <= range; cellX++) {
      const site = placer.surfaceRuinSite(cellX, cellZ);
      if ((site !== null) === wantsRuin) return { cellX, cellZ };
    }
  }
  return null;
}

describe('settlement sites', () => {
  it('returns null without a structure placer (structures mechanic off)', () => {
    expect(findNearestRuinSite(null, 0, 0, 128)).toBeNull();
    expect(findNearestRuinSite(makePlacer(1), 0, 0, 0)).toBeNull();
  });

  it('anchors to a nearby surface ruin footprint center', () => {
    const placer = makePlacer(1234);
    const cell = findCell(placer, true);
    expect(cell).not.toBeNull();
    const site = placer.surfaceRuinSite(cell!.cellX, cell!.cellZ);
    expect(site).not.toBeNull();

    const found = findNearestRuinSite(placer, site!.x, site!.z, 64);
    expect(found).toEqual(site);
  });

  it('stays null when no ruin lies within the search radius', () => {
    const placer = makePlacer(1234);
    const cell = findCell(placer, false);
    expect(cell).not.toBeNull();
    // Center of a ruin-less cell: the nearest possible ruin is at least a
    // half-cell (~128 blocks) away, outside a tight radius.
    const center = { x: cell!.cellX * 256 + 128, z: cell!.cellZ * 256 + 128 };
    expect(findNearestRuinSite(placer, center.x, center.z, 48)).toBeNull();
    // Widening the radius reaches the nearest ruin.
    expect(findNearestRuinSite(placer, center.x, center.z, 800)).not.toBeNull();
  });

  it('exposes footprint centers that sit inside the structure cell', () => {
    const placer = makePlacer(77);
    const cell = findCell(placer, true);
    const site = placer.surfaceRuinSite(cell!.cellX, cell!.cellZ)!;
    expect(site.x).toBeGreaterThanOrEqual(cell!.cellX * 256);
    expect(site.x).toBeLessThan((cell!.cellX + 1) * 256);
    expect(site.z).toBeGreaterThanOrEqual(cell!.cellZ * 256);
    expect(site.z).toBeLessThan((cell!.cellZ + 1) * 256);
  });
});
