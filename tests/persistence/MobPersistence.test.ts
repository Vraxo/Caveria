import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  setMobPackEnabled,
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

describe('mob persistence sanitization', () => {
  it('restores valid mob snapshots and ignores unknown species', () => {
    localStorage.setItem('caveria:world:v1:test', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'test',
      mobs: [
        {
          id: 7,
          species: 'sheep',
          position: [3, 5, 8],
          velocity: [1, -2, 0],
          health: 999,
          age: 40,
          hurtTimer: 0.2,
          state: { sheared: true, growthRemaining: 12 },
        },
        {
          id: 8,
          species: 'missing-species',
          position: [0, 0, 0],
          velocity: [0, 0, 0],
          health: 1,
          state: {},
        },
      ],
    }));

    const save = new WorldPersistence('test').load();

    expect(save?.mobs).toHaveLength(1);
    expect(save?.mobs[0]).toMatchObject({
      id: 7,
      species: 'sheep',
      position: [3, 5, 8],
      health: 8,
      state: { sheared: true, growthRemaining: 12 },
    });
  });

  it('preserves known optional-pack snapshots in saves when the pack is disabled', () => {
    localStorage.setItem('caveria:world:v1:quiet', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'quiet',
      featureProfile: { version: 1, enabledMobPacks: [] },
      mobs: [{
        id: 3,
        species: 'camel',
        position: [4, 8, 12],
        velocity: [0, 0, 0],
        health: 12,
        age: 24,
        hurtTimer: 0,
        state: { growthRemaining: 180, storage: [] },
      }],
    }));

    const save = new WorldPersistence('quiet').load();

    expect(save?.featureProfile.enabledMobPacks).toEqual(['surface-wildlife', 'cavern-creatures']);
    expect(save?.mobs).toHaveLength(1);
    expect(save?.mobs[0]).toMatchObject({
      id: 3,
      species: 'camel',
      position: [4, 8, 12],
      state: { growthRemaining: 180, storage: [] },
    });
  });

  it('preserves core-creature snapshots when their packs are disabled', () => {
    const featureProfile = setMobPackEnabled(
      setMobPackEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'surface-wildlife', false),
      'cavern-creatures',
      false
    );
    localStorage.setItem('caveria:world:v1:quiet-core', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'quiet-core',
      featureProfile,
      mobs: [
        {
          id: 21,
          species: 'sheep',
          position: [1, 3, 5],
          velocity: [0, 0, 0],
          health: 8,
          age: 10,
          hurtTimer: 0,
          state: { sheared: true },
        },
        {
          id: 22,
          species: 'cave-crawler',
          position: [2, 4, 6],
          velocity: [0, 0, 0],
          health: 14,
          age: 12,
          hurtTimer: 0,
          state: { attackTimer: 2 },
        },
      ],
    }));

    const save = new WorldPersistence('quiet-core').load();

    expect(save?.featureProfile.enabledMobPacks).toEqual(['desert-wildlife']);
    expect(save?.mobs.map((mob) => mob.species)).toEqual(['sheep', 'cave-crawler']);
    expect(save?.mobs.map((mob) => mob.state)).toEqual([
      { sheared: true },
      { attackTimer: 2 },
    ]);
  });

  it('defaults missing mob data for older saves to an empty collection', () => {
    localStorage.setItem('caveria:world:v1:test', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'test',
    }));

    expect(new WorldPersistence('test').load()?.mobs).toEqual([]);
  });
});
