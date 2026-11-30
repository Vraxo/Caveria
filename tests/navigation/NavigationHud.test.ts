import { describe, expect, it } from 'vitest';
import {
  compassTarget,
  minimapColorForBlock,
  normalizeAngle,
  relativeBearing,
  sampleMinimapColumn,
  structureIconPixel,
} from '../../src/navigation/NavigationHud';
import { BlockId } from '../../src/content/BlockId';

describe('compass bearing math', () => {
  it('normalizes angles into (−π, π]', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(Math.PI)).toBeCloseTo(Math.PI, 10);
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI, 10);
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 10);
    expect(normalizeAngle(-3 * Math.PI / 2)).toBeCloseTo(Math.PI / 2, 10);
  });

  it('reports a target dead ahead as zero bearing', () => {
    // yaw = 0 faces −Z; a target further along −Z is straight ahead.
    expect(relativeBearing(0, 0, 0, -10, 0)).toBeCloseTo(0, 10);
  });

  it('puts a target to the right at a positive (clockwise) bearing', () => {
    // Facing −Z, a target at +X is to the right.
    expect(relativeBearing(0, 0, 10, 0, 0)).toBeCloseTo(Math.PI / 2, 10);
  });

  it('puts a target to the left at a negative bearing', () => {
    expect(relativeBearing(0, 0, -10, 0, 0)).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('tracks the player turning: facing east, north is on the left', () => {
    // yaw = −π/2 faces +X (east); the target north (−Z) sits on the left.
    expect(relativeBearing(0, 0, 0, -10, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('resolves a diagonal target relative to a turned heading', () => {
    // Facing north-east (yaw = −π/4), a north target sits slightly left.
    const bearing = relativeBearing(0, 0, 0, -10, -Math.PI / 4);
    expect(bearing).toBeCloseTo(-Math.PI / 4, 10);
  });
});

describe('compass target selection', () => {
  it('points at world spawn when no waypoint is set', () => {
    expect(compassTarget(null, { x: 10, z: -20 })).toEqual({ x: 10, z: -20, label: 'Spawn' });
  });

  it('prefers the waypoint and relabels the needle when one is set', () => {
    expect(compassTarget([5, 40, 9], { x: 10, z: -20 }))
      .toEqual({ x: 5, z: 9, label: 'Waypoint' });
  });
});

describe('minimap colors', () => {
  it('maps known surface blocks to distinct terrain colors', () => {
    expect(minimapColorForBlock(BlockId.Grass)).toEqual([96, 142, 70]);
    expect(minimapColorForBlock(BlockId.Water)).toEqual([58, 110, 168]);
    expect(minimapColorForBlock(BlockId.Sand)).toEqual([216, 200, 152]);
    expect(minimapColorForBlock(BlockId.SnowGrass)).toEqual([222, 230, 234]);
    expect(minimapColorForBlock(BlockId.Air)).toEqual([40, 44, 52]);
  });

  it('prefers canopy or water found above the surface', () => {
    const canopy = sampleMinimapColumn(0, 0, 70, (_x, y) => {
      if (y === 74) return BlockId.OakLeaves;
      if (y === 70) return BlockId.Grass;
      return BlockId.Air;
    });
    expect(canopy).toEqual([74, 118, 62]);

    const lake = sampleMinimapColumn(0, 0, 40, (_x, y) => {
      if (y >= 41 && y <= 44) return BlockId.Water;
      if (y === 40) return BlockId.Sand;
      return BlockId.Air;
    });
    expect(lake).toEqual([58, 110, 168]);
  });

  it('falls back to the surface block when the band above is empty', () => {
    const ground = sampleMinimapColumn(0, 0, 60, (_x, y) => (y === 60 ? BlockId.Stone : BlockId.Air));
    expect(ground).toEqual([124, 126, 130]);

    // Unloaded chunks read as Air everywhere → void color.
    expect(sampleMinimapColumn(0, 0, 60, () => BlockId.Air)).toEqual([40, 44, 52]);
  });
});

describe('structure icon placement', () => {
  it('places a site at the map center when the player stands on it', () => {
    expect(structureIconPixel(100, 100, 100, 100)).toEqual({ x: 63, y: 63 });
  });

  it('keeps sites inside the map window visible', () => {
    // +28 blocks lands at pixel 119, within the 5 px safety margin.
    expect(structureIconPixel(128, 100, 100, 100)).not.toBeNull();
    expect(structureIconPixel(72, 100, 100, 100)).not.toBeNull();
  });

  it('drops off-grid sites instead of clamping them to the edge', () => {
    // Far outside the grid.
    expect(structureIconPixel(300, 100, 100, 100)).toBeNull();
    // The edge column itself: pixel 125 exceeds CANVAS_SIZE - 5.
    expect(structureIconPixel(131, 100, 100, 100)).toBeNull();
    expect(structureIconPixel(69, 100, 100, 100)).toBeNull();
  });
});
