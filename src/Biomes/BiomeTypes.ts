export const SURFACE_BIOMES = [
  'Desert Dunes',
  'Snowy Taiga',
  'Alpine Peaks',
  'Oak Forest',
  'Meadows',
] as const;

export type SurfaceBiome = typeof SURFACE_BIOMES[number];

export const CAVERN_BIOMES = [
  'Lush Bioluminescent Cavern',
  'Crystal Geode Hall',
  'Dripstone Depths',
] as const;

export type CavernBiome = typeof CAVERN_BIOMES[number];

export const SURFACE_BIOME_FALLBACK: SurfaceBiome = 'Meadows';
export const CAVERN_BIOME_FALLBACK: CavernBiome = 'Dripstone Depths';

export interface BiomeSelectionProfile {
  enabledSurfaceBiomes: ReadonlyArray<SurfaceBiome>;
  enabledCavernBiomes: ReadonlyArray<CavernBiome>;
}

export const DEFAULT_BIOME_SELECTION_PROFILE: BiomeSelectionProfile = Object.freeze({
  enabledSurfaceBiomes: Object.freeze([...SURFACE_BIOMES]),
  enabledCavernBiomes: Object.freeze([...CAVERN_BIOMES]),
});
