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
    expect(isMobPackEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'surface-wildlife')).toBe(true);
    expect(isMobPackEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'cavern-creatures')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'temperature')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'water-survival')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'weather')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'fishing')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'farming')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'beds')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'hunger')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'air-survival')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'fall-damage')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'day-night')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'combat')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'crafting')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'chest-storage')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'creative-mode')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'status-effects')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'loot-drops')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'world-ambience')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'structures')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'keep-inventory')).toBe(true);
    expect(isMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'advancements')).toBe(true);
    expect(isSurfaceBiomeEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'Desert Dunes')).toBe(true);
    expect(isCavernBiomeEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'Crystal Geode Hall')).toBe(true);
  });

  it('round-trips explicit empty and selected choices through versioned URLs', () => {
    const baselineOnly = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=21&mobPacks=&mechanics=&surfaceBiomes=&cavernBiomes='
    ));
    expect(baselineOnly.enabledMobPacks).toEqual([]);
    expect(baselineOnly.enabledMechanics).toEqual([]);
    expect(baselineOnly.enabledSurfaceBiomes).toEqual(['Meadows']);
    expect(baselineOnly.enabledCavernBiomes).toEqual(['Dripstone Depths']);
    expect(serializeWorldFeatureProfile(baselineOnly)).toEqual({
      featureProfileVersion: '21',
      mobPacks: '',
      mechanics: '',
      surfaceBiomes: 'Meadows',
      cavernBiomes: 'Dripstone Depths',
    });

    const selected = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=21&mobPacks=desert-wildlife,surface-wildlife,cavern-creatures'
      + '&mechanics=temperature,water-survival,weather,fishing,farming,beds,hunger,air-survival,fall-damage,day-night,combat,crafting,chest-storage,creative-mode,status-effects,loot-drops,world-ambience'
      + '&surfaceBiomes=Desert%20Dunes,Alpine%20Peaks'
      + '&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(selected.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Alpine Peaks', 'Meadows']);
    expect(selected.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
    expect(serializeWorldFeatureProfile(selected)).toEqual({
      featureProfileVersion: '21',
      mobPacks: 'desert-wildlife,surface-wildlife,cavern-creatures',
      mechanics: 'temperature,water-survival,weather,fishing,farming,beds,hunger,air-survival,fall-damage,day-night,combat,crafting,chest-storage,creative-mode,status-effects,loot-drops,world-ambience',
      surfaceBiomes: 'Desert Dunes,Alpine Peaks,Meadows',
      cavernBiomes: 'Crystal Geode Hall,Dripstone Depths',
    });
  });

  it('adds new packs and mechanics when migrating v11 URLs while defaulting omitted categories', () => {
    const profile = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=11&mobPacks='
    ));
    expect(profile.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(profile.enabledMechanics).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledMechanics);
    expect(profile.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(profile.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);

    const oldV12Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=12&mobPacks=desert-wildlife'
      + '&mechanics=temperature,fall-damage,day-night,combat'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Dripstone%20Depths'
    ));
    expect(oldV12Url.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(oldV12Url.enabledMechanics).toEqual([
      'temperature', 'fall-damage', 'day-night', 'combat',
      'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(oldV12Url.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(oldV12Url.enabledCavernBiomes).toEqual(['Dripstone Depths']);

    const oldV13Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=13&mobPacks=desert-wildlife'
      + '&mechanics=temperature,combat,crafting,chest-storage,creative-mode'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Dripstone%20Depths'
    ));
    expect(oldV13Url.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'chest-storage', 'creative-mode',
      'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);

    const oldV4Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=4&mobPacks=&mechanics=water-survival'
      + '&surfaceBiomes=Desert%20Dunes&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV4Url.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(oldV4Url.enabledMechanics).toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV4Url.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(oldV4Url.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV5Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=5&mobPacks=&mechanics=temperature,weather'
      + '&surfaceBiomes=Alpine%20Peaks&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV5Url.enabledMechanics).toEqual(['temperature', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV5Url.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(oldV5Url.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV6Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=6&mobPacks=&mechanics=temperature,fishing'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Lush%20Bioluminescent%20Cavern'
    ));
    expect(oldV6Url.enabledMechanics).toEqual(['temperature', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV6Url.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(oldV6Url.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);

    const oldV7Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=7&mobPacks=&mechanics=temperature,farming'
      + '&surfaceBiomes=Alpine%20Peaks&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV7Url.enabledMechanics).toEqual(['temperature', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV7Url.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(oldV7Url.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV8Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=8&mobPacks=&mechanics=temperature'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Lush%20Bioluminescent%20Cavern'
    ));
    expect(oldV8Url.enabledMechanics).toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV8Url.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(oldV8Url.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);

    const oldV9Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=9&mobPacks=&mechanics=temperature,hunger'
      + '&surfaceBiomes=Snowy%20Taiga&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV9Url.enabledMechanics).toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV9Url.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(oldV9Url.enabledCavernBiomes)
      .toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV10Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=10&mobPacks=&mechanics=temperature,air-survival'
      + '&surfaceBiomes=Snowy%20Taiga&cavernBiomes=Dripstone%20Depths'
    ));
    expect(oldV10Url.enabledMechanics).toEqual(['temperature', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(oldV10Url.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(oldV10Url.enabledCavernBiomes).toEqual(['Dripstone Depths']);
  });

  it('migrates profile v1 mob choices and enables later features by default', () => {
    const migrated = normalizeWorldFeatureProfile({ version: 1, enabledMobPacks: [] });
    expect(migrated.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(migrated.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds',
      'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat',
      'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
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
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migratedV2.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);

    const migratedV3 = normalizeWorldFeatureProfile({
      version: 3,
      enabledMobPacks: [],
      enabledMechanics: ['water-survival'],
    });
    expect(migratedV3.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(migratedV3.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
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
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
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
      .toEqual(['temperature', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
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
    expect(migrated.enabledMechanics).toEqual(['temperature', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(migrated.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
  });

  it('migrates profile v7 choices while enabling beds by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 7,
      enabledMobPacks: [],
      enabledMechanics: ['temperature', 'farming'],
      enabledSurfaceBiomes: ['Snowy Taiga'],
      enabledCavernBiomes: ['Lush Bioluminescent Cavern'],
    });
    expect(migrated.enabledMechanics).toEqual(['temperature', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(migrated.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
  });

  it('migrates profile v8 choices while enabling hunger and air survival by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 8,
      enabledMobPacks: [],
      enabledMechanics: ['temperature'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMechanics).toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates profile v9 choices while enabling air survival by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 9,
      enabledMobPacks: [],
      enabledMechanics: ['temperature', 'hunger'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMechanics).toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates profile v10 choices while enabling fall damage by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 10,
      enabledMobPacks: [],
      enabledMechanics: ['temperature', 'hunger', 'air-survival'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMechanics)
      .toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v11 pack and mechanic choices while enabling newer features by default', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 11,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'fall-damage'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });
    expect(migrated.enabledMobPacks).toEqual([
      'desert-wildlife', 'surface-wildlife', 'cavern-creatures',
    ]);
    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v12 profiles while preserving existing mechanic choices and enabling new rules', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 12,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v13 profiles while preserving v13 mechanic choices and enabling new rules', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 13,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode',
      'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v14 profiles while preserving v14 mechanic choices and enabling structures', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 14,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV14Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=14&mobPacks=desert-wildlife'
      + '&mechanics=temperature,combat,crafting,creative-mode'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Dripstone%20Depths'
    ));
    expect(oldV14Url.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(oldV14Url.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
  });

  it('migrates v15 profiles while preserving v15 mechanic choices and enabling keep-inventory', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 15,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV15Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=15&mobPacks=desert-wildlife'
      + '&mechanics=temperature,combat,crafting,creative-mode'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV15Url.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(oldV15Url.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
  });

  it('migrates v16 profiles while preserving v16 mechanic choices and enabling advancements', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 16,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV16Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=16&mobPacks=desert-wildlife'
      + '&mechanics=temperature,combat,crafting,creative-mode'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV16Url.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(oldV16Url.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
  });

  it('migrates v17 profiles while preserving v17 mechanic choices and enabling navigation', () => {
    const migrated = normalizeWorldFeatureProfile({
      version: 17,
      enabledMobPacks: ['desert-wildlife'],
      enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
      enabledSurfaceBiomes: ['Oak Forest'],
      enabledCavernBiomes: ['Crystal Geode Hall'],
    });

    expect(migrated.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'navigation',
      'trading', 'enchanting', 'bosses',
    ]);
    expect(migrated.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(migrated.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);

    const oldV17Url = parseWorldFeatureProfile(new URLSearchParams(
      'featureProfileVersion=17&mobPacks=desert-wildlife'
      + '&mechanics=temperature,combat,crafting,creative-mode'
      + '&surfaceBiomes=Oak%20Forest&cavernBiomes=Crystal%20Geode%20Hall'
    ));
    expect(oldV17Url.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(oldV17Url.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'navigation',
      'trading', 'enchanting', 'bosses',
    ]);
  });

  it('deduplicates known IDs, ignores unknown IDs, and keeps required fallback biomes', () => {
    const normalized = normalizeWorldFeatureProfile({
      version: WORLD_FEATURE_PROFILE_VERSION,
      enabledMobPacks: ['desert-wildlife', 'uninstalled-pack', 'desert-wildlife'],
      enabledMechanics: ['temperature', 'mod-mechanic', 'temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures'],
      enabledSurfaceBiomes: ['Desert Dunes', 'missing-biome', 'Desert Dunes'],
      enabledCavernBiomes: ['Crystal Geode Hall', 'missing-biome', 'Crystal Geode Hall'],
    });
    expect(normalized.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(normalized.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures']);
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
    const noSurfaceWildlife = setMobPackEnabled(noWildlife, 'surface-wildlife', false);
    const noCoreCreatures = setMobPackEnabled(noSurfaceWildlife, 'cavern-creatures', false);
    const noTemperature = setMechanicEnabled(noWildlife, 'temperature', false);
    const noWaterSurvival = setMechanicEnabled(noTemperature, 'water-survival', false);
    const noWeather = setMechanicEnabled(noWaterSurvival, 'weather', false);
    const noFishing = setMechanicEnabled(noWeather, 'fishing', false);
    const noFarming = setMechanicEnabled(noFishing, 'farming', false);
    const noBeds = setMechanicEnabled(noFarming, 'beds', false);
    const noHunger = setMechanicEnabled(noBeds, 'hunger', false);
    const noAirSurvival = setMechanicEnabled(noHunger, 'air-survival', false);
    const noFallDamage = setMechanicEnabled(noAirSurvival, 'fall-damage', false);
    const noDayNight = setMechanicEnabled(noFallDamage, 'day-night', false);
    const noCombat = setMechanicEnabled(noDayNight, 'combat', false);
    const noCreativeMode = setMechanicEnabled(noCombat, 'creative-mode', false);
    const noChestStorage = setMechanicEnabled(noCreativeMode, 'chest-storage', false);
    const noCrafting = setMechanicEnabled(noChestStorage, 'crafting', false);
    const noStatusEffects = setMechanicEnabled(noCrafting, 'status-effects', false);
    const noLootDrops = setMechanicEnabled(noStatusEffects, 'loot-drops', false);
    const noWorldAmbience = setMechanicEnabled(noLootDrops, 'world-ambience', false);
    const noDesert = setSurfaceBiomeEnabled(noWorldAmbience, 'Desert Dunes', false);
    const noGeode = setCavernBiomeEnabled(noDesert, 'Crystal Geode Hall', false);
    const attemptedNoFallback = setSurfaceBiomeEnabled(noGeode, 'Meadows', false);

    expect(noWildlife.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(noSurfaceWildlife.enabledMobPacks).toEqual(['cavern-creatures']);
    expect(noCoreCreatures.enabledMobPacks).toEqual([]);
    expect(noWildlife.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(noTemperature.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noWaterSurvival.enabledMechanics).toEqual(['weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noWeather.enabledMechanics).toEqual(['fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noFishing.enabledMechanics).toEqual(['farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noFarming.enabledMechanics).toEqual(['beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noBeds.enabledMechanics).toEqual(['hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noHunger.enabledMechanics).toEqual(['air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noAirSurvival.enabledMechanics).toEqual(['fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noFallDamage.enabledMechanics).toEqual(['day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noDayNight.enabledMechanics).toEqual(['combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noCombat.enabledMechanics).toEqual(['crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noCreativeMode.enabledMechanics).toEqual(['crafting', 'chest-storage', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noChestStorage.enabledMechanics).toEqual(['crafting', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noCrafting.enabledMechanics).toEqual(['status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noStatusEffects.enabledMechanics).toEqual(['loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noLootDrops.enabledMechanics).toEqual(['world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noWorldAmbience.enabledMechanics).toEqual(['structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(noDesert.enabledSurfaceBiomes).toEqual([
      'Snowy Taiga', 'Alpine Peaks', 'Oak Forest', 'Meadows',
    ]);
    expect(noGeode.enabledCavernBiomes).toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(attemptedNoFallback.enabledSurfaceBiomes).toContain('Meadows');
    expect(DEFAULT_WORLD_FEATURE_PROFILE.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes)
      .toEqual(['Desert Dunes', 'Snowy Taiga', 'Alpine Peaks', 'Oak Forest', 'Meadows']);
  });
});
