import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  WORLD_FEATURE_PROFILE_VERSION,
  isCavernBiomeEnabled,
  isMechanicEnabled,
  isMobPackEnabled,
  isSurfaceBiomeEnabled,
  normalizeWorldFeatureProfile,
  parseWorldFeatureProfile,
  serializeWorldFeatureProfile,
  setCavernBiomeEnabled,
  setMechanicEnabled,
  setMobPackEnabled,
  setSurfaceBiomeEnabled,
} from '../../src/features/WorldFeatureProfile';

describe('WorldFeatureProfile', () => {
  it('defaults missing choices to all built-in packs, mechanics, and biomes', () => {
    expect(parseWorldFeatureProfile(new URLSearchParams())).toEqual(
      DEFAULT_WORLD_FEATURE_PROFILE
    );
    expect(isMobPackEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'desert-wildlife')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'temperature')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'water-survival')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'weather')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'fishing')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'farming')).toBe(true);
    expect(isSurfaceBiomeEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'Desert Dunes')).toBe(true);
    expect(isCavernBiomeEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'Crystal Geode Hall')).toBe(true);
  });

  it('round-trips explicit empty and selected choices through versioned URLs', () => {
    const baselineOnly = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=7&mobPacks=&mechanics=&surfaceBiomes=&cavernBiomes='
    ));
    expect(baselineOnly.enabledMobPacks).toEqual([]);
    expect(baselineOnly.enabledMechanics).toEqual([]);
    expect(baselineOnly.enabledSurfaceBiomes).toEqual(['Meadows']);
    expect(baselineOnly.enabledCavernBiomes).toEqual(['Dripstone Depths']);
    expect(serializeWorldFeatureProfile(baselineOnly)).toEqual({
      featureProfileVersion: '7',
      mobPacks: '',
      mechanics: '',
      surfaceBiomes: 'Meadows',
      cavernBiomes: 'Dripstone Depths',
    });

    const selected = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=7&mobPacks=desert-wildlife'
      + '&mechanics=temperature,water-survival,weather,fishing,farming'
      + '&surfaceBiomes=Desert%20Dunes,Alpine%20Peaks'
      + '&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(selected.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Alpine Peaks', 'Meadows']);
    expect(selected.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
    expect(serializeWorldFeatureProfile(selected)).toEqual({
      featureProfileVersion: '7',
      mobPacks: 'desert-wildlife',
      mechanics: 'temperature,water-survival,weather,fishing,farming',
      surfaceBiomes: 'Desert Dunes,Alpine Peaks,Meadows',
      cavernBiomes: 'Crystal Geode Hall,Dripstone Depths',
    });
  });

  it('defaults omitted URL categories but preserves v7 explicit empty lists', () => {
    const profile = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=7&mobPacks='
    ));
    expect(profile.enabledMobPacks).toEqual([]);
    expect(profile.enabledMechanics).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledMechanics);
    expect(profile.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(profile.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);

    const oldV4Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=4&mobPacks=&mechanics=water-survival'
      + '&surfaceBiomes=Desert%20Dunes&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV4Url.enabledMobPacks).toEqual([]);
    expect(oldV4Url.enabledMechanics).toEqual(['water-survival', 'weather', 'fishing', 'farming']);
    expect(oldV4Url.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(oldV4Url.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV5Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=5&mobPacks=&mechanics=temperature,weather'
      + '&surfaceBiomes=Alpine%20Peaks&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV5Url.enabledMechanics).toEqual(['temperature', 'weather', 'fishing', 'farming']);
    expect(oldV5Url.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(oldV5Url.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV6Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=6&mobPacks=&mechanics=temperature,fishing'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Lush%20Bioluminescent%20Cavern'
    ));
    expect(oldV6Url.enabledMechanics).toEqual(['temperature', 'fishing', 'farming']);
    expect(oldV6Url.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(oldV6Url.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
  });

  it('migrates profile v1 mob choices and enables later features by default', () => {
    const migrated = normalizeWorldFeatureProfile({ version: 1, enabledMobPacks: [] });
    expect(migrated.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(migrated.enabledMobPacks).toEqual([]);
    expect(migrated.enabledMechanics).toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming']);
    expect(migrated.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(migrated.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);
  });

  it('migrates profile v2 and v3 mechanic choices while enabling newer features by default', () => {
    const migratedV2 = normalizeWorldFeatureProfile({
      version: 2,
      enabledMobPacks: [],
      enabledMechanics: [],
    });
    expect(migratedV2.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
    expect(migratedV2.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);

    const migratedV3 = normalizeWorldFeatureProfile({
      version: 3,
      enabledMobPacks: [],
      enabledMechanics: ['water-survival'],
    });
    expect(migratedV3.enabledMobPacks).toEqual([]);
    expect(migratedV3.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
    expect(migratedV3.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(migratedV3.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);
  });

  it('migrates profile v4 biome and mechanic choices while enabling newer mechanics', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 4,
      enabledMobPacks: [],
      enabledMechanics: ['water-survival'],
      enabledSurfaceBiomes: ['Desert Dunes'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates profile v5 biome and mechanic choices while enabling fishing by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 5,
      enabledMobPacks: [],
      enabledMechanics: ['temperature', 'weather'],
      enabledSurfaceBiomes: ['Alpine Peaks'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMechanics)
      .toEqual(['temperature', 'weather', 'fishing', 'farming']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates profile v6 choices while enabling farming by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 6,
      enabledMobPacks: [],
      enabledMechanics: ['temperature', 'fishing'],
      enabledSurfaceBiomes: ['Snowy Taiga'],
      enabledCavernBiomes: ['Lush Bioluminescent Cavern'],
    });
    expect(migrated.enabledMechanics).toEqual(['temperature', 'fishing', 'farming']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(migrated.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
  });

  it('deduplicates known IDs, ignores unknown IDs, and keeps required fallback biomes', () => {
    const normalized = normalizeWorldFeatureProfile({
      version: WORLD_FEATURE_PROFILE_VERSION,
      enabledMobPacks: ['desert-wildlife', 'uninstalled-pack', 'desert-wildlife'],
      enabledMechanics: ['temperature', 'mod-mechanic', 'temperature', 'water-survival', 'weather', 'fishing', 'farming'],
      enabledSurfaceBiomes: ['Desert Dunes', 'missing-biome', 'Desert Dunes'],
      enabledCavernBiomes: ['Crystal Geode Hall', 'missing-biome', 'Crystal Geode Hall'],
    });
    expect(normalized.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(normalized.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming']);
    expect(normalized.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(normalized.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('falls back safely when the profile version or shape is unsupported', () => {
    expect(normalizeWorldFeatureProfile({
      version: 999,
      enabledMobPacks: [],
      enabledMechanics: [],
      enabledSurfaceBiomes: [],
      enabledCavernBiomes: [],
    })).toEqual(DEFAULT_WORLD_FEATURE_PROFILE);
    expect(normalizeWorldFeatureProfile({
      version: WORLD_FEATURE_PROFILE_VERSION,
      enabledMobPacks: [],
      enabledMechanics: [],
      enabledSurfaceBiomes: [],
    })).toEqual(DEFAULT_WORLD_FEATURE_PROFILE);
  });

  it('toggles packs, mechanics, and biomes without mutating the original profile', () => {
    const noWildlife = setMobPackEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'desert-wildlife',
      false
    );
    const noTemperature = setMechanicEnabled(noWildlife, 'temperature', false);
    const noWaterSurvival = setMechanicEnabled(noTemperature, 'water-survival', false);
    const noWeather = setMechanicEnabled(noWaterSurvival, 'weather', false);
    const noFishing = setMechanicEnabled(noWeather, 'fishing', false);
    const noFarming = setMechanicEnabled(noFishing, 'farming', false);
    const noDesert = setSurfaceBiomeEnabled(noFarming, 'Desert Dunes', false);
    const noGeode = setCavernBiomeEnabled(noDesert, 'Crystal Geode Hall', false);
    const attemptedNoFallback = setSurfaceBiomeEnabled(noGeode, 'Meadows', false);

    expect(noWildlife.enabledMobPacks).toEqual([]);
    expect(noWildlife.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(noTemperature.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
    expect(noWaterSurvival.enabledMechanics).toEqual(['weather', 'fishing', 'farming']);
    expect(noWeather.enabledMechanics).toEqual(['fishing', 'farming']);
    expect(noFishing.enabledMechanics).toEqual(['farming']);
    expect(noFarming.enabledMechanics).toEqual([]);
    expect(noDesert.enabledSurfaceBiomes).toEqual([
      'Snowy Taiga', 'Alpine Peaks', 'Oak Forest', 'Meadows',
    ]);
    expect(noGeode.enabledCavernBiomes).toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(attemptedNoFallback.enabledSurfaceBiomes).toContain('Meadows');
    expect(DEFAULT_WORLD_FEATURE_PROFILE.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming']);
    expect(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes)
      .toEqual(['Desert Dunes', 'Snowy Taiga', 'Alpine Peaks', 'Oak Forest', 'Meadows']);
  });
});
