import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  WORLD_FEATURE_PROFILE_VERSION,
  normalizeWorldFeatureProfile,
} from '../../src/features/WorldFeatureProfile';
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
    expect(profile?.enabledMobPacks).toEqual([]);
    expect(profile?.enabledMechanics)
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming']);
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
    expect(profile?.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(profile?.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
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
    expect(profile?.enabledMobPacks).toEqual([]);
    expect(profile?.enabledMechanics)
      .toEqual(['water-survival', 'weather', 'fishing', 'farming']);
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
    expect(save?.featureProfile.enabledMobPacks).toEqual([]);
    expect(save?.featureProfile.enabledMechanics)
      .toEqual(['temperature', 'weather', 'fishing', 'farming']);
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
      .toEqual(['temperature', 'water-survival', 'fishing', 'farming']);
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
      .toEqual(['temperature', 'water-survival', 'weather', 'fishing', 'farming']);
    expect(save?.featureProfile.enabledSurfaceBiomes).toEqual(['Snowy Taiga', 'Meadows']);
    expect(save?.featureProfile.enabledCavernBiomes)
      .toEqual(['Lush Bioluminescent Cavern', 'Dripstone Depths']);
    expect(save?.farms).toEqual([
      { x: 1, y: 2, z: 3, crop: 'berries', stage: 2, growthRemaining: 10, drySeconds: 4 },
    ]);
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
