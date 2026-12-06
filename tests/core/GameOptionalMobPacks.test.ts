import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockId } from '../../src/content/BlockId';
import { ItemId } from '../../src/items/Item';
import { Game } from '../../src/core/Game';
import {
  DEFAULT_WORLD_FEATURE_PROFILE,
  setMechanicEnabled,
  setMobPackEnabled,
  type WorldFeatureProfile,
} from '../../src/features/WorldFeatureProfile';

const featureMocks = vi.hoisted(() => ({
  camelConstructions: vi.fn(),
  createWildlife: vi.fn(),
  temperatureConstructions: vi.fn(),
  waterSurvivalConstructions: vi.fn(),
  fishingConstructions: vi.fn(),
  farmingConstructions: vi.fn(),
  bedConstructions: vi.fn(),
  weatherConstructions: vi.fn(),
  weatherRestores: vi.fn(),
  navigationConstructions: vi.fn(),
  surfaceConstructions: vi.fn(),
  cavernConstructions: vi.fn(),
  behaviors: [{ species: 'camel' }, { species: 'vulture' }],
  surfaceBehaviors: [
    { species: 'chicken' },
    { species: 'sheep' },
    { species: 'rabbit' },
    { species: 'polar-bear' },
  ],
  cavernBehaviors: [{ species: 'crystal-mite' }, { species: 'cave-crawler' }],
  wandererConstructions: vi.fn(),
  wandererBehavior: { species: 'wanderer' },
  sentinelConstructions: vi.fn(),
  sentinelBehavior: { species: 'vault-sentinel' },
}));

vi.mock('../../src/trading/WandererSpecies', () => ({
  WandererSpecies: class {
    public constructor(...args: unknown[]) {
      featureMocks.wandererConstructions(...args);
      return featureMocks.wandererBehavior as never;
    }
  },
}));

vi.mock('../../src/bosses/VaultSentinelSpecies', () => ({
  VaultSentinelSpecies: class {
    public constructor(...args: unknown[]) {
      featureMocks.sentinelConstructions(...args);
      return featureMocks.sentinelBehavior as never;
    }
  },
}));

vi.mock('../../src/navigation/NavigationHud', () => ({
  NavigationHud: class {
    public constructor(...args: unknown[]) {
      featureMocks.navigationConstructions(...args);
    }
    public update(): void {}
    public setWaypoint(): void {}
    public waypointSnapshot(): [number, number, number] | null {
      return null;
    }
  },
}));

vi.mock('../../src/DesertWildlife/CamelRidingController', () => ({
  CamelRidingController: class {
    public constructor(...args: unknown[]) {
      featureMocks.camelConstructions(...args);
    }
  },
}));

vi.mock('../../src/DesertWildlife/createDesertWildlife', () => ({
  createDesertWildlife: (...args: unknown[]) => {
    featureMocks.createWildlife(...args);
    return featureMocks.behaviors;
  },
}));

vi.mock('../../src/entities/ChickenSpecies', () => ({
  createChickenSpecies: (...args: unknown[]) => {
    featureMocks.surfaceConstructions('chicken', ...args);
    return featureMocks.surfaceBehaviors[0];
  },
}));
vi.mock('../../src/entities/SheepSpecies', () => ({
  createSheepSpecies: (...args: unknown[]) => {
    featureMocks.surfaceConstructions('sheep', ...args);
    return featureMocks.surfaceBehaviors[1];
  },
}));
vi.mock('../../src/entities/RabbitSpecies', () => ({
  createRabbitSpecies: (...args: unknown[]) => {
    featureMocks.surfaceConstructions('rabbit', ...args);
    return featureMocks.surfaceBehaviors[2];
  },
}));
vi.mock('../../src/entities/PolarBearSpecies', () => ({
  PolarBearSpecies: class {
    public constructor(...args: unknown[]) {
      featureMocks.surfaceConstructions('polar-bear', ...args);
      return featureMocks.surfaceBehaviors[3] as never;
    }
  },
}));
vi.mock('../../src/entities/CrystalMiteSpecies', () => ({
  CrystalMiteSpecies: class {
    public constructor(...args: unknown[]) {
      featureMocks.cavernConstructions('crystal-mite', ...args);
      return featureMocks.cavernBehaviors[0] as never;
    }
  },
}));
vi.mock('../../src/entities/CaveCrawlerSpecies', () => ({
  CaveCrawlerSpecies: class {
    public constructor(...args: unknown[]) {
      featureMocks.cavernConstructions('cave-crawler', ...args);
      return featureMocks.cavernBehaviors[1] as never;
    }
  },
}));

vi.mock('../../src/gameplay/FishingManager', () => ({
  FishingManager: class {
    public constructor(...args: unknown[]) {
      featureMocks.fishingConstructions(...args);
    }

    public update(): void {}
  },
}));

vi.mock('../../src/gameplay/FarmingManager', () => ({
  FarmingManager: class {
    public constructor(...args: unknown[]) {
      featureMocks.farmingConstructions(...args);
    }
  },
}));

vi.mock('../../src/gameplay/BedManager', () => ({
  BedManager: class {
    public constructor(...args: unknown[]) {
      featureMocks.bedConstructions(...args);
    }

    public update(): void {}
    public snapshots(): unknown[] { return []; }
    public respawnSnapshot(): null { return null; }
    public place(): boolean { return false; }
    public use(): void {}
    public breakAt(): void {}
    public getRespawnBedLocation(): null { return null; }
    public getRespawnPoint(): null { return null; }
  },
}));

vi.mock('../../src/gameplay/WaterSurvivalSystem', () => ({
  WaterSurvivalSystem: class {
    public constructor(...args: unknown[]) {
      featureMocks.waterSurvivalConstructions(...args);
    }
  },
}));

vi.mock('../../src/rendering/WeatherSystem', () => ({
  WeatherSystem: class {
    public constructor(...args: unknown[]) {
      featureMocks.weatherConstructions(...args);
    }

    public restore(snapshot: unknown): void {
      featureMocks.weatherRestores(snapshot);
    }
  },
}));

vi.mock('../../src/gameplay/TemperatureSystem', () => ({
  TemperatureSystem: class {
    public temperature = 50;
    public movementMultiplier = 1;

    public constructor(...args: unknown[]) {
      featureMocks.temperatureConstructions(...args);
    }

    public recoverAfterSleep(): void {}
  },
}));

function createUninitializedGame(profile: WorldFeatureProfile) {
  const mobs = {
    register: vi.fn(),
    restore: vi.fn(),
  };
  const statusEffects = {
    attachTemperature: vi.fn(),
    poison: vi.fn(),
  };
  const weather = { attach: vi.fn() };
  const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, {
    featureProfile: profile,
    optionalFeaturesInitialized: false,
    savedMobSnapshots: [{ id: 7, species: 'camel' }],
    savedFarmSnapshots: [{
      x: 1, y: 2, z: 3, crop: 'berries', stage: 2, growthRemaining: 10, drySeconds: 4,
    }],
    savedBedSnapshots: [{
      footX: 4, footY: 9, footZ: 2, headX: 5, headY: 9, headZ: 2,
    }],
    savedRespawnBed: [4, 9, 2],
    beds: null,
    savedTemperature: 37,
    savedWeather: { phase: 'rain', intensity: 0.5, timeRemaining: 20 },
    mobs,
    player: {},
    world: { shaderMaterials: { water: new THREE.MeshBasicMaterial() }, setWaterAppearance: vi.fn() },
    scene: {},
    vitals: {},
    armor: {},
    drops: {},
    particles: {},
    audio: {},
    dayNight: { isNight: true },
    weather,
    statusEffects,
    openCamelStorage: vi.fn(),
  });
  return { game, mobs, statusEffects, weather };
}

async function initializeOptionalFeatures(game: object): Promise<void> {
  const initialize = Object.getOwnPropertyDescriptor(
    Game.prototype,
    'initializeOptionalFeatures'
  )!.value as (this: object) => Promise<void>;
  await initialize.call(game);
}

function registerFeatureParticipants(game: object): void {
  const register = Object.getOwnPropertyDescriptor(
    Game.prototype,
    'registerFeatureParticipants'
  )!.value as (this: object) => void;
  register.call(game);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Game optional feature initialization', () => {
  it('skips temperature construction when disabled while loading other selected features', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'temperature',
      false
    );
    const { game, mobs, statusEffects } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.temperatureConstructions).not.toHaveBeenCalled();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(statusEffects.attachTemperature).not.toHaveBeenCalled();
    expect(featureMocks.camelConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.createWildlife).toHaveBeenCalledOnce();
    expect(featureMocks.surfaceConstructions).toHaveBeenCalledTimes(4);
    expect(featureMocks.cavernConstructions).toHaveBeenCalledTimes(2);
    expect(mobs.register).toHaveBeenCalledTimes(
      featureMocks.behaviors.length
      + featureMocks.surfaceBehaviors.length
      + featureMocks.cavernBehaviors.length
      + 2 // wanderer + vault sentinel (trading and bosses on by default)
    );
    expect(mobs.restore).toHaveBeenCalledWith([{ id: 7, species: 'camel' }]);
  });

  it('loads temperature independently when Desert Wildlife is disabled', async () => {
    const profile = setMobPackEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'desert-wildlife',
      false
    );
    const { game, mobs, statusEffects } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(statusEffects.attachTemperature).toHaveBeenCalledOnce();
    expect(featureMocks.camelConstructions).not.toHaveBeenCalled();
    expect(featureMocks.createWildlife).not.toHaveBeenCalled();
    expect(featureMocks.surfaceConstructions).toHaveBeenCalledTimes(4);
    expect(featureMocks.cavernConstructions).toHaveBeenCalledTimes(2);
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).toEqual([
      ...featureMocks.surfaceBehaviors,
      ...featureMocks.cavernBehaviors,
      featureMocks.wandererBehavior,
      featureMocks.sentinelBehavior,
    ]);
    expect(mobs.restore).toHaveBeenCalledWith([{ id: 7, species: 'camel' }]);
    expect(statusEffects.attachTemperature.mock.invocationCallOrder[0])
      .toBeLessThan(mobs.restore.mock.invocationCallOrder[0]);
  });

  it('registers all selected features before restoring saved mobs', async () => {
    const { game, mobs, statusEffects, weather } = createUninitializedGame(DEFAULT_WORLD_FEATURE_PROFILE);

    await initializeOptionalFeatures(game);

    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.fishingConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.farmingConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.bedConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.bedConstructions.mock.calls[0][6]).toEqual([{
      footX: 4, footY: 9, footZ: 2, headX: 5, headY: 9, headZ: 2,
    }]);
    expect(featureMocks.bedConstructions.mock.calls[0][7]).toEqual([4, 9, 2]);
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherRestores).toHaveBeenCalledWith({
      phase: 'rain', intensity: 0.5, timeRemaining: 20,
    });
    expect(weather.attach).toHaveBeenCalledOnce();
    expect(statusEffects.attachTemperature).toHaveBeenCalledOnce();
    expect(featureMocks.camelConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.createWildlife).toHaveBeenCalledOnce();
    expect(featureMocks.surfaceConstructions).toHaveBeenCalledTimes(4);
    expect(featureMocks.cavernConstructions).toHaveBeenCalledTimes(2);
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).toEqual([
      ...featureMocks.behaviors,
      ...featureMocks.surfaceBehaviors,
      ...featureMocks.cavernBehaviors,
      featureMocks.wandererBehavior,
      featureMocks.sentinelBehavior,
    ]);
    expect(mobs.restore).toHaveBeenCalledWith([{ id: 7, species: 'camel' }]);
    expect(mobs.register.mock.invocationCallOrder[0])
      .toBeLessThan(mobs.restore.mock.invocationCallOrder[0]);
    expect(featureMocks.waterSurvivalConstructions.mock.invocationCallOrder[0])
      .toBeLessThan(mobs.restore.mock.invocationCallOrder[0]);
  });

  it('skips Surface Wildlife without affecting the other creature packs', async () => {
    const profile = setMobPackEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'surface-wildlife',
      false
    );
    const { game, mobs } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.surfaceConstructions).not.toHaveBeenCalled();
    expect(featureMocks.cavernConstructions).toHaveBeenCalledTimes(2);
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).toEqual([
      ...featureMocks.behaviors,
      ...featureMocks.cavernBehaviors,
      featureMocks.wandererBehavior,
      featureMocks.sentinelBehavior,
    ]);
  });

  it('skips Cavern Creatures without affecting the other creature packs', async () => {
    const profile = setMobPackEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'cavern-creatures',
      false
    );
    const { game, mobs } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.surfaceConstructions).toHaveBeenCalledTimes(4);
    expect(featureMocks.cavernConstructions).not.toHaveBeenCalled();
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).toEqual([
      ...featureMocks.behaviors,
      ...featureMocks.surfaceBehaviors,
      featureMocks.wandererBehavior,
      featureMocks.sentinelBehavior,
    ]);
  });

  it('skips weather construction and attachment when weather is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'weather',
      false
    );
    const { game, weather } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.weatherConstructions).not.toHaveBeenCalled();
    expect(featureMocks.weatherRestores).not.toHaveBeenCalled();
    expect(weather.attach).not.toHaveBeenCalled();
    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
  });

  it('skips farming construction when farming is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'farming',
      false
    );
    const { game } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.farmingConstructions).not.toHaveBeenCalled();
    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.fishingConstructions).toHaveBeenCalledOnce();
  });

  it('skips bed construction when beds are disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'beds',
      false
    );
    const { game } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.bedConstructions).not.toHaveBeenCalled();
    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.fishingConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.farmingConstructions).toHaveBeenCalledOnce();
  });

  it('retains saved farm plots without registering growth updates when farming is disabled', () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'farming',
      false
    );
    const savedFarmSnapshots = [{
      x: 1, y: 2, z: 3, crop: 'berries', stage: 2, growthRemaining: 10, drySeconds: 4,
    }];
    const participants: Array<{
      id: string;
      updates?: unknown;
      snapshot?: () => unknown;
    }> = [];
    const features = {
      register(participant: typeof participants[number]) {
        participants.push(participant);
        return this;
      },
    };
    const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, {
      features,
      featureProfile: profile,
      savedFarmSnapshots,
    });

    registerFeatureParticipants(game);

    const farmParticipant = participants.find(({ id }) => id === 'farms-disabled-state');
    expect(farmParticipant?.updates).toBeUndefined();
    expect(farmParticipant?.snapshot?.()).toEqual({ farms: savedFarmSnapshots });
    expect(participants.some(({ id }) => id === 'farms')).toBe(false);
  });

  it('retains saved beds and respawn data without updates when beds are disabled', () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'beds',
      false
    );
    const { game } = createUninitializedGame(profile);
    const participants: Array<{
      id: string;
      updates?: unknown;
      snapshot?: () => unknown;
    }> = [];
    const features = {
      register(participant: typeof participants[number]) {
        participants.push(participant);
        return this;
      },
    };
    Object.assign(game, { features });

    registerFeatureParticipants(game);

    const bedParticipant = participants.find(({ id }) => id === 'beds-disabled-state');
    expect(bedParticipant?.updates).toBeUndefined();
    expect(bedParticipant?.snapshot?.()).toEqual({
      beds: [{ footX: 4, footY: 9, footZ: 2, headX: 5, headY: 9, headZ: 2 }],
      respawnBed: [4, 9, 2],
    });
    expect(participants.some(({ id }) => id === 'beds')).toBe(false);
  });

  it('uses world spawn instead of dormant bed respawn when beds are disabled', () => {
    const worldSpawn = { x: 3, y: 64, z: -2 };
    const world = {
      findSpawnPoint: vi.fn(() => worldSpawn),
      generateInitialArea: vi.fn(),
    };
    const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, {
      beds: null,
      savedRespawnBed: [4, 9, 2],
      world,
    });
    const findRespawnPoint = Object.getOwnPropertyDescriptor(
      Game.prototype,
      'findRespawnPoint'
    )!.value as (this: object) => unknown;

    expect(findRespawnPoint.call(game)).toBe(worldSpawn);
    expect(world.findSpawnPoint).toHaveBeenCalledOnce();
    expect(world.generateInitialArea).toHaveBeenCalledWith(3, -2, 2);
  });

  it('clears disabled bed pairs, drops one bed, and forgets their respawn state', () => {
    const blocks = new Map<string, BlockId>([
      ['4,9,2', BlockId.BedFoot],
      ['5,9,2', BlockId.BedHead],
    ]);
    const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
    const bed = { footX: 4, footY: 9, footZ: 2, headX: 5, headY: 9, headZ: 2 };
    const savedBedSnapshots = [{ ...bed }];
    const world = {
      getBlock: (x: number, y: number, z: number) => blocks.get(key(x, y, z)) ?? BlockId.Air,
      setBlock: (x: number, y: number, z: number, block: BlockId) => {
        blocks.set(key(x, y, z), block);
      },
    };
    const spawnDrop = vi.fn();
    const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, {
      world,
      drops: { spawnDrop },
      savedBedSnapshots,
      savedRespawnBed: [4, 9, 2],
    });
    const breakBed = Object.getOwnPropertyDescriptor(
      Game.prototype,
      'breakDisabledBed'
    )!.value as (this: object, x: number, y: number, z: number, drop: boolean) => void;

    breakBed.call(game, 5, 9, 2, true);

    expect(blocks.get('4,9,2')).toBe(BlockId.Air);
    expect(blocks.get('5,9,2')).toBe(BlockId.Air);
    expect(savedBedSnapshots).toEqual([]);
    expect((game as { savedRespawnBed: unknown }).savedRespawnBed).toBeNull();
    expect(spawnDrop).toHaveBeenCalledWith(4.5, 9.5, 2.5, { id: ItemId.Bed, count: 1 });
  });

  it('clears crop blocks above farmland when farming is disabled', () => {
    const blocks = new Map<string, BlockId>([
      ['4,8,2', BlockId.FarmlandWet],
      ['4,9,2', BlockId.BerryBushMature],
    ]);
    const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
    const world = {
      getBlock: (x: number, y: number, z: number) => blocks.get(key(x, y, z)) ?? BlockId.Air,
      setBlock: (x: number, y: number, z: number, block: BlockId) => {
        blocks.set(key(x, y, z), block);
      },
    };
    const game = Object.assign(Object.create(Game.prototype) as Record<string, unknown>, { world });
    const clearCrop = Object.getOwnPropertyDescriptor(
      Game.prototype,
      'clearDisabledFarmCrop'
    )!.value as (this: object, x: number, y: number, z: number) => boolean;

    expect(clearCrop.call(game, 4, 8, 2)).toBe(false);
    expect(blocks.get('4,8,2')).toBe(BlockId.FarmlandWet);
    expect(blocks.get('4,9,2')).toBe(BlockId.Air);
  });

  it('installs quality visuals if either water survival or fishing is enabled', async () => {
    const profile = setMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'water-survival', false);
    const { game } = createUninitializedGame(profile);
    await initializeOptionalFeatures(game);
    expect((game.world as { setWaterAppearance: ReturnType<typeof vi.fn> }).setWaterAppearance).toHaveBeenCalledOnce();
  });

  it('does not install quality visuals when both quality mechanics are disabled', async () => {
    const profile = setMechanicEnabled(setMechanicEnabled(DEFAULT_WORLD_FEATURE_PROFILE, 'water-survival', false), 'fishing', false);
    const { game } = createUninitializedGame(profile);
    await initializeOptionalFeatures(game);
    expect((game.world as { setWaterAppearance: ReturnType<typeof vi.fn> }).setWaterAppearance).not.toHaveBeenCalled();
  });

  it('skips fishing construction independently when fishing is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'fishing',
      false
    );
    const { game, mobs } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.fishingConstructions).not.toHaveBeenCalled();
    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).toHaveBeenCalledOnce();
    expect(featureMocks.weatherConstructions).toHaveBeenCalledOnce();
    expect(mobs.restore).toHaveBeenCalledWith([{ id: 7, species: 'camel' }]);
  });

  it('skips water survival independently when it is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'water-survival',
      false
    );
    const { game, statusEffects } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
    expect(statusEffects.attachTemperature).toHaveBeenCalledOnce();
    expect(featureMocks.waterSurvivalConstructions).not.toHaveBeenCalled();
    expect(featureMocks.fishingConstructions).toHaveBeenCalledOnce();
  });

  it('loads the navigation HUD when the navigation mechanic is enabled', async () => {
    const { game } = createUninitializedGame(DEFAULT_WORLD_FEATURE_PROFILE);

    await initializeOptionalFeatures(game);

    expect(featureMocks.navigationConstructions).toHaveBeenCalledOnce();
  });

  it('loads the wanderer NPC when the trading mechanic is enabled', async () => {
    const { game } = createUninitializedGame(DEFAULT_WORLD_FEATURE_PROFILE);

    await initializeOptionalFeatures(game);

    expect(featureMocks.wandererConstructions).toHaveBeenCalledOnce();
  });

  it('loads the vault sentinel when the bosses mechanic is enabled', async () => {
    const { game } = createUninitializedGame(DEFAULT_WORLD_FEATURE_PROFILE);

    await initializeOptionalFeatures(game);

    expect(featureMocks.sentinelConstructions).toHaveBeenCalledOnce();
  });

  it('skips the vault sentinel when bosses are disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'bosses',
      false
    );
    const { game, mobs } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.sentinelConstructions).not.toHaveBeenCalled();
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).not.toContain(
      featureMocks.sentinelBehavior
    );
  });

  it('skips the wanderer NPC when trading is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'trading',
      false
    );
    const { game, mobs } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.wandererConstructions).not.toHaveBeenCalled();
    expect(mobs.register.mock.calls.map(([behavior]) => behavior)).not.toContain(
      featureMocks.wandererBehavior
    );
  });

  it('skips the navigation HUD when navigation is disabled', async () => {
    const profile = setMechanicEnabled(
      DEFAULT_WORLD_FEATURE_PROFILE,
      'navigation',
      false
    );
    const { game } = createUninitializedGame(profile);

    await initializeOptionalFeatures(game);

    expect(featureMocks.navigationConstructions).not.toHaveBeenCalled();
    expect(featureMocks.temperatureConstructions).toHaveBeenCalledOnce();
  });
});
