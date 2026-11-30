import { BlockId } from '../content/BlockId';
import {
  BIOME_DEFINITIONS,
  BiomeDefinitionRegistry,
  type CavernBiomeDefinition,
  type SurfaceBiomeDefinition,
} from '../Biomes/BiomeDefinitions';
import {
  BIOME_SIZE_PROFILES,
  DEFAULT_BIOME_SIZE,
  type BiomeSize,
} from '../Biomes/BiomeSize';
import {
  DEFAULT_BIOME_SELECTION_PROFILE,
  type BiomeSelectionProfile,
  type CavernBiome,
  type SurfaceBiome,
} from '../Biomes/BiomeTypes';
import { CHUNK_HEIGHT, CHUNK_SIZE, Chunk, SEA_LEVEL } from './Chunk';
import { SeededNoise } from './Noise';
import { BiomeDecoratorRegistry } from '../Biomes/BiomeDecoratorRegistry';
import { createDefaultBiomeDecoratorRegistry } from '../Biomes/DefaultBiomeDecorators';
// Type-only: disabled worlds never load the Structures feature at runtime.
import type { StructurePlacer } from '../Structures/StructurePlacer';

export type { CavernBiome, SurfaceBiome } from '../Biomes/BiomeTypes';

const SURFACE_TEMPERATURE_SCALE = 0.00085;
const SURFACE_HUMIDITY_SCALE = 0.00095;
const CAVERN_BIOME_SCALE = 0.0025;

export class TerrainGen {
  public readonly seed: number;
  private readonly terrainNoise: SeededNoise;
  private readonly tempNoise: SeededNoise;
  private readonly humidityNoise: SeededNoise;
  private readonly caveNoiseA: SeededNoise;
  private readonly caveNoiseB: SeededNoise;
  private readonly caveBiomeNoise: SeededNoise;
  private readonly oreNoise: SeededNoise;
  private readonly biomeDefinitions: BiomeDefinitionRegistry;
  private structures: StructurePlacer | null = null;

  constructor(
    seed: number,
    private readonly decorators: BiomeDecoratorRegistry = createDefaultBiomeDecoratorRegistry(),
    biomeDefinitions: BiomeDefinitionRegistry = BIOME_DEFINITIONS,
    public readonly biomeSize: BiomeSize = DEFAULT_BIOME_SIZE,
    biomeSelection: BiomeSelectionProfile = DEFAULT_BIOME_SELECTION_PROFILE
  ) {
    this.biomeDefinitions = new BiomeDefinitionRegistry(
      biomeDefinitions.surface,
      biomeDefinitions.cavern,
      biomeSelection
    );
    this.seed = seed;
    this.terrainNoise = new SeededNoise(seed);
    this.tempNoise = new SeededNoise(seed ^ 0x51f2a93d);
    this.humidityNoise = new SeededNoise(seed ^ 0x7b3e19d5);
    this.caveNoiseA = new SeededNoise(seed ^ 0x9e3779b9);
    this.caveNoiseB = new SeededNoise(seed ^ 0x85ebca6b);
    this.caveBiomeNoise = new SeededNoise(seed ^ 0x2f6e2b11);
    this.oreNoise = new SeededNoise(seed ^ 0xc2b2ae35);
  }

  public getSurfaceTemperatureNoise(wx: number, wz: number): number {
    const frequency = BIOME_SIZE_PROFILES[this.biomeSize].surfaceFrequencyMultiplier;
    return this.tempNoise.fbm2D(
      wx * SURFACE_TEMPERATURE_SCALE * frequency,
      wz * SURFACE_TEMPERATURE_SCALE * frequency,
      1
    );
  }

  public getSurfaceBiomeDefinition(
    wx: number,
    wz: number,
    surfaceY?: number,
    temperatureNoise?: number
  ): SurfaceBiomeDefinition {
    const resolvedSurfaceY = surfaceY ?? this.getSurfaceHeight(wx, wz);
    const frequency = BIOME_SIZE_PROFILES[this.biomeSize].surfaceFrequencyMultiplier;
    return this.biomeDefinitions.selectSurface({
      surfaceY: resolvedSurfaceY,
      temperatureNoise: temperatureNoise ?? this.getSurfaceTemperatureNoise(wx, wz),
      humidityNoise: this.humidityNoise.fbm2D(
        wx * SURFACE_HUMIDITY_SCALE * frequency + 120,
        wz * SURFACE_HUMIDITY_SCALE * frequency - 90,
        1
      ),
    });
  }

  public getSurfaceBiome(wx: number, wz: number, surfaceY?: number): SurfaceBiome {
    return this.getSurfaceBiomeDefinition(wx, wz, surfaceY).id;
  }

  public getCavernBiomeDefinition(wx: number, wz: number): CavernBiomeDefinition {
    const frequency = BIOME_SIZE_PROFILES[this.biomeSize].cavernFrequencyMultiplier;
    const noise = this.caveBiomeNoise.fbm2D(
      wx * CAVERN_BIOME_SCALE * frequency,
      wz * CAVERN_BIOME_SCALE * frequency,
      2
    );
    return this.biomeDefinitions.selectCavern(noise);
  }

  public getCavernBiome(wx: number, wz: number): CavernBiome {
    return this.getCavernBiomeDefinition(wx, wz).id;
  }

  public getBiomeLabelAt(wx: number, wy: number, wz: number): string {
    const surfaceY = this.getSurfaceHeight(wx, wz);
    if (wy < surfaceY - 8 && wy < 42) {
      return this.getCavernBiome(wx, wz);
    }
    return this.getSurfaceBiome(wx, wz, surfaceY);
  }

  public getSurfaceHeight(wx: number, wz: number): number {
    const continent = this.terrainNoise.fbm2D(wx * 0.0045, wz * 0.0045, 3);
    const detail = this.terrainNoise.fbm2D(wx * 0.016, wz * 0.016, 4);
    const ridgeRaw = 1 - Math.abs(this.terrainNoise.noise2D(wx * 0.008, wz * 0.008));
    const mountainMask = Math.max(0, continent + 0.16);
    const mountains = ridgeRaw * ridgeRaw * mountainMask * 28;

    const h = SEA_LEVEL + 6 + continent * 14 + detail * 8.5 + mountains;
    return Math.max(8, Math.min(CHUNK_HEIGHT - 16, Math.floor(h)));
  }

  /**
   * Injects the optional structure placer before generation starts. Callers load the placer
   * dynamically only when the world's `structures` mechanic is enabled.
   */
  public attachStructures(placer: StructurePlacer): void {
    this.structures = placer;
  }

  public populateChunk(chunk: Chunk): void {
    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;

    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const surfaceBiomes: SurfaceBiomeDefinition[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
    const cavernBiomes: CavernBiomeDefinition[] = new Array(CHUNK_SIZE * CHUNK_SIZE);
    const coldBiomesEnabled = this.biomeDefinitions.enabledSurfaceBiomes.some((id) =>
      this.biomeDefinitions.getSurface(id).tags.includes('cold')
    );

    // Pass 1: Surface biome blocks, Deepslate strata, Spaghetti + Cathedral Caverns, Ores, Aquifers
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const colIdx = lz * CHUNK_SIZE + lx;
        const surfaceY = this.getSurfaceHeight(wx, wz);
        const temperatureNoise = this.getSurfaceTemperatureNoise(wx, wz);
        const surfaceBiome = this.getSurfaceBiomeDefinition(wx, wz, surfaceY, temperatureNoise);
        const cavernBiome = this.getCavernBiomeDefinition(wx, wz);

        heights[colIdx] = surfaceY;
        surfaceBiomes[colIdx] = surfaceBiome;
        cavernBiomes[colIdx] = cavernBiome;

        const isShore = surfaceY <= SEA_LEVEL + 2;
        const coolShore = coldBiomesEnabled
          && isShore
          && temperatureNoise < -0.1
          && !surfaceBiome.tags.includes('cold');
        const slateBoundary = 25 + Math.floor(this.oreNoise.noise2D(wx * 0.09, wz * 0.09) * 3);

        for (let y = 0; y <= Math.max(surfaceY, SEA_LEVEL); y++) {
          if (y === 0) {
            chunk.set(lx, y, lz, BlockId.Bedrock);
            continue;
          }

          if (y > surfaceY) {
            chunk.set(lx, y, lz, BlockId.Water);
            continue;
          }

          // Resolve biome-owned surface materials, then shared deep strata.
          const depth = surfaceY - y;
          let block: BlockId;
          if (depth === 0) {
            block = y < SEA_LEVEL - 1
              ? BlockId.Dirt
              : isShore
                ? (coolShore ? BlockId.Stone : surfaceBiome.terrain.shoreSurfaceBlock(surfaceY, SEA_LEVEL))
                : surfaceBiome.terrain.surfaceBlock(surfaceY);
          } else if (depth <= 3) {
            block = surfaceBiome.terrain.shallowSubsurfaceBlock(depth, isShore && !coolShore);
          } else {
            const biomeStrata = surfaceBiome.terrain.deepSubsurfaceBlock?.(depth) ?? null;
            block = biomeStrata ?? (y <= slateBoundary ? BlockId.DeepSlate : BlockId.Stone);
          }

          // 3D Cave & Signature "Caveria" Cathedral Cavern Carving
          const allowSurfaceOpening = surfaceY > SEA_LEVEL + 3;
          const maxCaveY = allowSurfaceOpening ? surfaceY : surfaceY - 4;
          if (y > 2 && y <= maxCaveY) {
            // Winding spaghetti tunnels connecting surface to depths
            const n1 = this.caveNoiseA.noise3D(wx * 0.031, y * 0.042, wz * 0.031);
            const n2 = this.caveNoiseB.noise3D(wx * 0.031 + 57.3, y * 0.042 - 19.1, wz * 0.031 + 83.7);
            const spaghetti = n1 * n1 + n2 * n2 < 0.02;

            // Broad subterranean cathedral halls centered around y=14..32
            let cathedral = false;
            if (y >= 8 && y <= 38) {
              const verticalMask = 1 - Math.pow((y - 22) / 15, 2); // peaks at y=22
              const hallNoise = this.caveNoiseA.noise3D(wx * 0.015 - 31, y * 0.026, wz * 0.015 + 17);
              // Leave occasional natural rock pillars inside massive halls
              const pillarNoise = this.caveNoiseB.noise2D(wx * 0.055, wz * 0.055);
              if (hallNoise + verticalMask * 0.4 > 0.66 && pillarNoise < 0.4) {
                cathedral = true;
              }
            }

            if (spaghetti || cathedral) {
              // Shallow subterranean aquifer pools at the very bottom of deep caverns
              if (y <= 10) {
                chunk.set(lx, y, lz, BlockId.Water);
              } else {
                chunk.set(lx, y, lz, BlockId.Air);
              }
              continue;
            }
          }

          // Ore veins inside Stone & Deepslate
          if (block === BlockId.Stone || block === BlockId.DeepSlate) {
            const coalVal = this.oreNoise.noise3D(wx * 0.11, y * 0.11, wz * 0.11);
            if (coalVal > 0.68) {
              block = BlockId.CoalOre;
            } else if (y < 36) {
              const goldVal = this.oreNoise.noise3D(wx * 0.13 + 120, y * 0.13 + 45, wz * 0.13 - 80);
              if (goldVal > 0.72) {
                block = BlockId.GoldOre;
              }
            }
          }

          chunk.set(lx, y, lz, block);
        }
      }
    }

    const coordinateRandom = (x: number, z: number, salt: number) =>
      this.terrainNoise.coordRandom2D(x, z, salt);
    const crystalNoiseAt = (x: number, y: number, z: number) =>
      this.oreNoise.noise3D(x * 0.21 - 40, y * 0.21 + 90, z * 0.21 + 30);

    // Pass 2: Signature "Caveria" Underground Biome Decoration (y = 3..42)
    for (let lz = 1; lz < CHUNK_SIZE - 1; lz++) {
      const wz = baseZ + lz;
      for (let lx = 1; lx < CHUNK_SIZE - 1; lx++) {
        const wx = baseX + lx;
        const columnIndex = lz * CHUNK_SIZE + lx;
        const cavernBiome = cavernBiomes[columnIndex];
        const maxDecorY = Math.min(42, heights[columnIndex] - 5);

        for (let y = 3; y <= maxDecorY; y++) {
          this.decorators.decorateCavern(cavernBiome.id, {
            chunk,
            lx,
            y,
            lz,
            wx,
            wz,
            current: chunk.get(lx, y, lz),
            below: chunk.get(lx, y - 1, lz),
            above: chunk.get(lx, y + 1, lz),
            random: this.terrainNoise.coordRandom2D(wx + y * 13, wz - y * 7, 41),
            coordinateRandom,
            crystalNoiseAt,
          });
        }
      }
    }

    // Pass 3: Surface Flora per Biome (Oak Trees, Frosted Spruce Pines, Desert Cacti)
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      const wz = baseZ + lz;
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = baseX + lx;
        const columnIndex = lz * CHUNK_SIZE + lx;
        const surfaceY = heights[columnIndex];
        if (surfaceY <= SEA_LEVEL + 2 || surfaceY >= CHUNK_HEIGHT - 14) continue;

        this.decorators.decorateSurface(surfaceBiomes[columnIndex].id, {
          chunk,
          lx,
          lz,
          wx,
          wz,
          surfaceY,
          topBlock: chunk.get(lx, surfaceY, lz),
          random: this.terrainNoise.coordRandom2D(wx, wz, 7),
          coordinateRandom,
        });
      }
    }

    // Pass 4: Optional structures stamp last so they own their footprint.
    this.structures?.stampChunk(chunk);

    chunk.markMeshDirty();
  }

}
