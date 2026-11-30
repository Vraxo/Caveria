import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  WORLD_FEATURE_PROFILE_VERSION,
  normalizeWorldFeatureProfile,
} from '../../src/features/WorldFeatureProfile';
import { ItemId } from '../../src/items/Item';
import { SAVE_VERSION, WorldPersistence } from '../../src/persistence/WorldPersistence';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  public get length(): number { return this.values.size; }
  public clear(): void { this.values.clear(); }
  public getItem(key: string): string | null { return this.values.get(key) ?? null; }
  public key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  public removeItem(key: string): void { this.values.delete(key); }
  public setItem(key: string, value: string): void { this.values.set(key, value); }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
  });
});

describe('world feature profile persistence', () => {
  it('migrates existing saves without a profile to the default full profile', () => {
    localStorage.setItem('caveria:world:v1:legacy', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'legacy',
    }));

    expect(new WorldPersistence('legacy').load()?.featureProfile)
      .toEqual(DEFAULT_WORLD_FEATURE_PROFILE);
  });

  it('migrates saved v1 profiles to the current version and preserves pack selection', () => {
    localStorage.setItem('caveria:world:v1:profile-v1', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v1',
      featureProfile: { version: 1, enabledMobPacks: [] },
    }));

    const profile = new WorldPersistence('profile-v1').load()?.featureProfile;
    expect(profile?.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(profile?.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(profile?.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(profile?.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(profile?.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);
  });

  it('migrates saved v2 profiles with their temperature choice and enables newer mechanics', () => {
    localStorage.setItem('caveria:world:v1:profile-v2', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v2',
      featureProfile: {
        version: 2,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: [],
      },
    }));

    const profile = new WorldPersistence('profile-v2').load()?.featureProfile;
    expect(profile?.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(profile?.enabledMobPacks).toEqual([
      'desert-wildlife', 'surface-wildlife', 'cavern-creatures',
    ]);
    expect(profile?.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(profile?.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(profile?.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);
  });

  it('migrates saved v3 profiles while preserving mechanic selections', () => {
    localStorage.setItem('caveria:world:v1:profile-v3', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v3',
      featureProfile: {
        version: 3,
        enabledMobPacks: [],
        enabledMechanics: ['water-survival'],
      },
    }));

    const profile = new WorldPersistence('profile-v3').load()?.featureProfile;
    expect(profile?.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(profile?.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(profile?.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(profile?.enabledSurfaceBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledSurfaceBiomes);
    expect(profile?.enabledCavernBiomes).toEqual(DEFAULT_WORLD_FEATURE_PROFILE.enabledCavernBiomes);
  });

  it('migrates v4 saves without losing biome or saved-weather state', () => {
    localStorage.setItem('caveria:world:v1:profile-v4', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v4',
      featureProfile: {
        version: 4,
        enabledMobPacks: [],
        enabledMechanics: ['temperature'],
        enabledSurfaceBiomes: ['Alpine Peaks'],
        enabledCavernBiomes: ['Lush Bioluminescent Cavern'],
      },
      weather: { phase: 'storm', intensity: 0.8, timeRemaining: 42 },
    }));

    const save = new WorldPersistence('profile-v4').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['temperature', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(save?.weather).toEqual({ phase: 'storm', intensity: 0.8, timeRemaining: 42 });
  });

  it('migrates saved v5 profiles by enabling later mechanics while preserving selections', () => {
    localStorage.setItem('caveria:world:v1:profile-v5', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v5',
      featureProfile: {
        version: 5,
        enabledMobPacks: [],
        enabledMechanics: ['temperature', 'water-survival'],
        enabledSurfaceBiomes: ['Desert Dunes'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
      weather: { phase: 'rain', intensity: 0.6, timeRemaining: 55 },
    }));

    const save = new WorldPersistence('profile-v5').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
    expect(save?.weather).toEqual({ phase: 'rain', intensity: 0.6, timeRemaining: 55 });
  });

  it('migrates v6 saves with farming enabled and retains their saved crop plots', () => {
    localStorage.setItem('caveria:world:v1:profile-v6', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v6',
      featureProfile: {
        version: 6,
        enabledMobPacks: [],
        enabledMechanics: ['temperature', 'water-survival', 'weather', 'fishing'],
        enabledSurfaceBiomes: ['Snowy Taiga'],
        enabledCavernBiomes: ['Lush Bioluminescent Cavern'],
      },
      farms: [{
        x: 1, y: 2, z: 3, crop: 'berries', stage: 2, growthRemaining: 10, drySeconds: 4,
      }],
    }));

    const save = new WorldPersistence('profile-v6').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(save?.farms).toEqual([
      { x: 1, y: 2, z: 3, crop: 'berries', stage: 2, growthRemaining: 10, drySeconds: 4 },
    ]);
  });

  it('migrates v7 saves with beds enabled and preserves saved bed and respawn snapshots', () => {
    const bed = { footX: -2, footY: 10, footZ: 5, headX: -1, headY: 10, headZ: 5 };
    localStorage.setItem('caveria:world:v1:profile-v7', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v7',
      featureProfile: {
        version: 7,
        enabledMobPacks: [],
        enabledMechanics: ['temperature', 'water-survival', 'weather', 'fishing', 'farming'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
      beds: [bed],
      respawnBed: [bed.footX, bed.footY, bed.footZ],
    }));

    const save = new WorldPersistence('profile-v7').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
    expect(save?.beds).toEqual([bed]);
    expect(save?.respawnBed).toEqual([bed.footX, bed.footY, bed.footZ]);
  });

  it('migrates v8 saves with hunger on while retaining bed choices and snapshots', () => {
    const bed = { footX: 6, footY: 11, footZ: -3, headX: 6, headY: 11, headZ: -2 };
    localStorage.setItem('caveria:world:v1:profile-v8', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v8',
      featureProfile: {
        version: 8,
        enabledMobPacks: [],
        enabledMechanics: ['temperature'],
        enabledSurfaceBiomes: ['Desert Dunes'],
        enabledCavernBiomes: ['Dripstone Depths'],
      },
      beds: [bed],
      respawnBed: [bed.footX, bed.footY, bed.footZ],
    }));

    const save = new WorldPersistence('profile-v8').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual(['temperature', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Desert Dunes', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Dripstone Depths']);
    expect(save?.beds).toEqual([bed]);
    expect(save?.respawnBed).toEqual([bed.footX, bed.footY, bed.footZ]);
  });

  it('migrates v9 saves with air survival on while retaining hunger and bed snapshots', () => {
    const bed = { footX: 2, footY: 9, footZ: -4, headX: 3, headY: 9, headZ: -4 };
    localStorage.setItem('caveria:world:v1:profile-v9', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v9',
      featureProfile: {
        version: 9,
        enabledMobPacks: [],
        enabledMechanics: ['beds', 'hunger'],
        enabledSurfaceBiomes: ['Snowy Taiga'],
        enabledCavernBiomes: ['Lush Bioluminescent Cavern'],
      },
      beds: [bed],
      respawnBed: [bed.footX, bed.footY, bed.footZ],
    }));

    const save = new WorldPersistence('profile-v9').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual(['beds', 'hunger', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(save?.beds).toEqual([bed]);
    expect(save?.respawnBed).toEqual([bed.footX, bed.footY, bed.footZ]);
  });

  it('migrates v10 saves with fall damage on while retaining air and bed choices', () => {
    const bed = { footX: -5, footY: 12, footZ: 7, headX: -4, headY: 12, headZ: 7 };
    localStorage.setItem('caveria:world:v1:profile-v10', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v10',
      featureProfile: {
        version: 10,
        enabledMobPacks: [],
        enabledMechanics: ['beds', 'air-survival'],
        enabledSurfaceBiomes: ['Alpine Peaks'],
        enabledCavernBiomes: ['Dripstone Depths'],
      },
      beds: [bed],
      respawnBed: [bed.footX, bed.footY, bed.footZ],
    }));

    const save = new WorldPersistence('profile-v10').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['beds', 'air-survival', 'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Alpine Peaks', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Dripstone Depths']);
    expect(save?.beds).toEqual([bed]);
    expect(save?.respawnBed).toEqual([bed.footX, bed.footY, bed.footZ]);
  });

  it('migrates v12 world rules without discarding saved furnace or chest contents', () => {
    const furnace = {
      x: 3, y: 8, z: -2,
      input: { id: ItemId.GoldOre, count: 2 },
      fuel: { id: ItemId.Coal, count: 4 },
      output: { id: ItemId.GoldIngot, count: 1 },
      burnRemaining: 13,
      burnTotal: 80,
      smeltProgress: 5,
    };
    const chestSlots = new Array(27).fill(null) as Array<{ id: ItemId; count: number } | null>;
    chestSlots[0] = { id: ItemId.GoldIngot, count: 6 };
    const chest = { x: 7, y: 9, z: -4, slots: chestSlots };
    localStorage.setItem('caveria:world:v1:profile-v12', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v12',
      featureProfile: {
        version: 12,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'day-night', 'combat'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
      furnaces: [furnace],
      chests: [chest],
    }));

    const save = new WorldPersistence('profile-v12').load();
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.furnaces).toEqual([furnace]);
    expect(save?.chests[0].slots).toEqual(chestSlots);
  });

  it('migrates v13 saved profiles while preserving explicit choices and defaulting v14 rules on', () => {
    localStorage.setItem('caveria:world:v1:profile-v13', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v13',
      featureProfile: {
        version: 13,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'day-night', 'creative-mode'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
    }));

    const save = new WorldPersistence('profile-v13').load();
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'day-night', 'creative-mode',
      'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v14 saved profiles while preserving choices and enabling structures', () => {
    localStorage.setItem('caveria:world:v1:profile-v14', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v14',
      featureProfile: {
        version: 14,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'day-night', 'creative-mode', 'status-effects', 'loot-drops', 'world-ambience'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
    }));

    const save = new WorldPersistence('profile-v14').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'day-night', 'creative-mode',
      'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v15 saved profiles while preserving choices and enabling keep-inventory', () => {
    localStorage.setItem('caveria:world:v1:profile-v15', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v15',
      featureProfile: {
        version: 15,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
    }));

    const save = new WorldPersistence('profile-v15').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'keep-inventory', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v16 saved profiles while preserving choices and enabling advancements', () => {
    localStorage.setItem('caveria:world:v1:profile-v16', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v16',
      featureProfile: {
        version: 16,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
    }));

    const save = new WorldPersistence('profile-v16').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'advancements', 'navigation', 'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('migrates v17 saved profiles while preserving choices and enabling navigation', () => {
    localStorage.setItem('caveria:world:v1:profile-v17', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'profile-v17',
      featureProfile: {
        version: 17,
        enabledMobPacks: ['desert-wildlife'],
        enabledMechanics: ['temperature', 'combat', 'crafting', 'creative-mode'],
        enabledSurfaceBiomes: ['Oak Forest'],
        enabledCavernBiomes: ['Crystal Geode Hall'],
      },
    }));

    const save = new WorldPersistence('profile-v17').load();
    expect(save?.featureProfile.version).toBe(WORLD_FEATURE_PROFILE_VERSION);
    expect(save?.featureProfile.enabledMechanics).toEqual([
      'temperature', 'combat', 'crafting', 'creative-mode', 'navigation',
      'trading', 'enchanting', 'bosses',
    ]);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Oak Forest', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes).toEqual(['Crystal Geode Hall', 'Dripstone Depths']);
  });

  it('restores a saved profile and lists it with the world summary', () => {
    const profile = normalizeWorldFeatureProfile({
      version: WORLD_FEATURE_PROFILE_VERSION,
      enabledMobPacks: [],
      enabledMechanics: [],
      enabledSurfaceBiomes: [],
      enabledCavernBiomes: [],
    });
    localStorage.setItem('caveria:world:v1:quiet', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'quiet',
      featureProfile: profile,
    }));

    expect(new WorldPersistence('quiet').load()?.featureProfile).toEqual(profile);
    expect(WorldPersistence.listWorlds()[0].featureProfile).toEqual(profile);
  });

  it('normalizes unsupported stored profile versions instead of breaking world loading', () => {
    localStorage.setItem('caveria:world:v1:future', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'future',
      featureProfile: { version: 999, enabledMobPacks: [], enabledMechanics: [] },
    }));

    expect(new WorldPersistence('future').load()?.featureProfile)
      .toEqual(DEFAULT_WORLD_FEATURE_PROFILE);
  });
});
