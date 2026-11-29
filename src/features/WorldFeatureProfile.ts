import {
  CAVERN_BIOMES,
  CAVERN_BIOME_FALLBACK,
  DEFAULT_BIOME_SELECTION_PROFILE,
  SURFACE_BIOMES,
  SURFACE_BIOME_FALLBACK,
  type BiomeSelectionProfile,
  type CavernBiome,
  type SurfaceBiome,
} from '../Biomes/BiomeTypes';

export const WORLD_FEATURE_PROFILE_VERSION = 11 as const;

export const MOB_PACK_IDS = ['desert-wildlife'] as const;
export type MobPackId = typeof MOB_PACK_IDS[number];

export const MECHANIC_IDS = [
  'temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage',
] as const;
export type MechanicId = typeof MECHANIC_IDS[number];

const V2_MECHANIC_IDS = ['temperature'] as const;
const V3_MECHANIC_IDS = ['temperature', 'water-survival'] as const;
const V4_MECHANIC_IDS = ['temperature', 'water-survival'] as const;
const V5_MECHANIC_IDS = ['temperature', 'water-survival', 'weather'] as const;
const V6_MECHANIC_IDS = ['temperature', 'water-survival', 'weather', 'fishing'] as const;
const V7_MECHANIC_IDS = ['temperature', 'water-survival', 'weather', 'fishing', 'farming'] as const;
const V8_MECHANIC_IDS = ['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds'] as const;
const V9_MECHANIC_IDS = ['temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger'] as const;
const V10_MECHANIC_IDS = [
  'temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival',
] as const;

/** Per-world content, biome, and mechanic choices; part of world identity, not a user preference. */
export interface WorldFeatureProfile extends BiomeSelectionProfile {
  version: typeof WORLD_FEATURE_PROFILE_VERSION;
  enabledMobPacks: ReadonlyArray<MobPackId>;
  enabledMechanics: ReadonlyArray<MechanicId>;
}

export const DEFAULT_WORLD_FEATURE_PROFILE: WorldFeatureProfile = Object.freeze({
  version: WORLD_FEATURE_PROFILE_VERSION,
  enabledMobPacks: Object.freeze([...MOB_PACK_IDS]),
  enabledMechanics: Object.freeze([...MECHANIC_IDS]),
  enabledSurfaceBiomes: DEFAULT_BIOME_SELECTION_PROFILE.enabledSurfaceBiomes,
  enabledCavernBiomes: DEFAULT_BIOME_SELECTION_PROFILE.enabledCavernBiomes,
});

function filterIds<TId extends string>(
  value: unknown,
  allowed: readonly TId[],
  required: readonly TId[] = []
): TId[] {
  const selected = new Set<TId>();
  if (Array.isArray(value)) {
    for (const id of value) {
      if (typeof id === 'string' && (allowed as readonly string[]).includes(id)) {
        selected.add(id as TId);
      }
    }
  }
  for (const id of required) selected.add(id);
  return allowed.filter((id) => selected.has(id));
}

function createProfile(
  enabledMobPacks: unknown,
  enabledMechanics: unknown,
  enabledSurfaceBiomes: unknown = SURFACE_BIOMES,
  enabledCavernBiomes: unknown = CAVERN_BIOMES
): WorldFeatureProfile {
  return {
    version: WORLD_FEATURE_PROFILE_VERSION,
    enabledMobPacks: Object.freeze(filterIds(enabledMobPacks, MOB_PACK_IDS)),
    enabledMechanics: Object.freeze(filterIds(enabledMechanics, MECHANIC_IDS)),
    enabledSurfaceBiomes: Object.freeze(filterIds(
      enabledSurfaceBiomes,
      SURFACE_BIOMES,
      [SURFACE_BIOME_FALLBACK]
    )),
    enabledCavernBiomes: Object.freeze(filterIds(
      enabledCavernBiomes,
      CAVERN_BIOMES,
      [CAVERN_BIOME_FALLBACK]
    )),
  };
}

/** Normalizes persisted data and migrates older profile shapes without changing user choices. */
export function normalizeWorldFeatureProfile(value: unknown): WorldFeatureProfile {
  if (!value || typeof value !== 'object') return DEFAULT_WORLD_FEATURE_PROFILE;
  const profile = value as Record<string, unknown>;

  // Profile v1 only described mob packs; every mechanic and biome introduced later gets its default.
  if (profile.version === 1 && Array.isArray(profile.enabledMobPacks)) {
    return createProfile(profile.enabledMobPacks, MECHANIC_IDS);
  }

  // Profile v2 knew temperature; enable later mechanics by default while preserving that choice.
  if (profile.version === 2 && Array.isArray(profile.enabledMobPacks)) {
    const previousMechanics = Array.isArray(profile.enabledMechanics)
      ? filterIds(profile.enabledMechanics, V2_MECHANIC_IDS)
      : [...V2_MECHANIC_IDS];
    return createProfile(
      profile.enabledMobPacks,
      [...previousMechanics, 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage']
    );
  }

  // Profile v3 knew water survival; later mechanics default on while earlier choices are preserved.
  if (
    profile.version === 3
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V3_MECHANIC_IDS), 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage']
    );
  }

  // Profile v4 selected biomes; later mechanics default on while previous choices stay intact.
  if (
    profile.version === 4
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V4_MECHANIC_IDS), 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v5 had biomes and weather; later mechanics default on while previous choices stay intact.
  if (
    profile.version === 5
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V5_MECHANIC_IDS), 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v6 added fishing; later mechanics default on while saved choices remain intact.
  if (
    profile.version === 6
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V6_MECHANIC_IDS), 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v7 had farming; later mechanics default on while prior choices stay intact.
  if (
    profile.version === 7
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V7_MECHANIC_IDS), 'beds', 'hunger', 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v8 added beds; later hunger and air mechanics default on while earlier choices stay intact.
  if (
    profile.version === 8
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V8_MECHANIC_IDS), 'hunger', 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v9 added hunger; enable air survival while retaining all prior choices.
  if (
    profile.version === 9
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V9_MECHANIC_IDS), 'air-survival', 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v10 added air survival; default fall damage on while preserving all earlier choices.
  if (
    profile.version === 10
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      profile.enabledMobPacks,
      [...filterIds(profile.enabledMechanics, V10_MECHANIC_IDS), 'fall-damage'],
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  if (
    profile.version !== WORLD_FEATURE_PROFILE_VERSION
    || !Array.isArray(profile.enabledMobPacks)
    || !Array.isArray(profile.enabledMechanics)
    || !Array.isArray(profile.enabledSurfaceBiomes)
    || !Array.isArray(profile.enabledCavernBiomes)
  ) {
    return DEFAULT_WORLD_FEATURE_PROFILE;
  }
  return createProfile(
    profile.enabledMobPacks,
    profile.enabledMechanics,
    profile.enabledSurfaceBiomes,
    profile.enabledCavernBiomes
  );
}

function parseList(value: string | null, defaults: readonly string[]): readonly string[] {
  if (value === null) return defaults;
  return value === '' ? [] : value.split(',');
}

/** Missing URL categories default to built-ins; versioned empty biome lists keep their baseline biome. */
export function parseWorldFeatureProfile(params: URLSearchParams): WorldFeatureProfile {
  const requestedVersion = params.get('featureProfileVersion');
  const mobPacks = parseList(params.get('mobPacks'), MOB_PACK_IDS);

  if (requestedVersion === null) {
    // URLs from v1 had mobPacks only; v2 URLs added mechanics but no explicit schema version.
    if (params.has('mechanics')) {
      return createProfile(
        mobPacks,
        [...parseList(params.get('mechanics'), V2_MECHANIC_IDS), 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage']
      );
    }
    return createProfile(mobPacks, MECHANIC_IDS);
  }

  const version = Number(requestedVersion);
  if (version === 1) return createProfile(mobPacks, MECHANIC_IDS);
  if (version === 2) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V2_MECHANIC_IDS), 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage']
    );
  }
  if (version === 3) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V3_MECHANIC_IDS), 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage']
    );
  }
  if (version === 4) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V4_MECHANIC_IDS), 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 5) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V5_MECHANIC_IDS), 'fishing', 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 6) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V6_MECHANIC_IDS), 'farming', 'beds', 'hunger', 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 7) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V7_MECHANIC_IDS), 'beds', 'hunger', 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 8) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V8_MECHANIC_IDS), 'hunger', 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 9) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V9_MECHANIC_IDS), 'air-survival', 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version === 10) {
    return createProfile(
      mobPacks,
      [...parseList(params.get('mechanics'), V10_MECHANIC_IDS), 'fall-damage'],
      parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
      parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
    );
  }
  if (version !== WORLD_FEATURE_PROFILE_VERSION) return DEFAULT_WORLD_FEATURE_PROFILE;

  return createProfile(
    mobPacks,
    parseList(params.get('mechanics'), MECHANIC_IDS),
    parseList(params.get('surfaceBiomes'), SURFACE_BIOMES),
    parseList(params.get('cavernBiomes'), CAVERN_BIOMES)
  );
}

export interface SerializedWorldFeatureProfile {
  featureProfileVersion: string;
  mobPacks: string;
  mechanics: string;
  surfaceBiomes: string;
  cavernBiomes: string;
}

export function serializeWorldFeatureProfile(profile: WorldFeatureProfile): SerializedWorldFeatureProfile {
  const normalized = normalizeWorldFeatureProfile(profile);
  return {
    featureProfileVersion: String(normalized.version),
    mobPacks: normalized.enabledMobPacks.join(','),
    mechanics: normalized.enabledMechanics.join(','),
    surfaceBiomes: normalized.enabledSurfaceBiomes.join(','),
    cavernBiomes: normalized.enabledCavernBiomes.join(','),
  };
}

export function isMobPackEnabled(profile: WorldFeatureProfile, packId: MobPackId): boolean {
  return normalizeWorldFeatureProfile(profile).enabledMobPacks.includes(packId);
}

export function setMobPackEnabled(
  profile: WorldFeatureProfile,
  packId: MobPackId,
  enabled: boolean
): WorldFeatureProfile {
  const normalized = normalizeWorldFeatureProfile(profile);
  const selected = new Set(normalized.enabledMobPacks);
  if (enabled) selected.add(packId);
  else selected.delete(packId);
  return createProfile(
    [...selected],
    normalized.enabledMechanics,
    normalized.enabledSurfaceBiomes,
    normalized.enabledCavernBiomes
  );
}

export function isMechanicEnabled(profile: WorldFeatureProfile, mechanicId: MechanicId): boolean {
  return normalizeWorldFeatureProfile(profile).enabledMechanics.includes(mechanicId);
}

export function setMechanicEnabled(
  profile: WorldFeatureProfile,
  mechanicId: MechanicId,
  enabled: boolean
): WorldFeatureProfile {
  const normalized = normalizeWorldFeatureProfile(profile);
  const selected = new Set(normalized.enabledMechanics);
  if (enabled) selected.add(mechanicId);
  else selected.delete(mechanicId);
  return createProfile(
    normalized.enabledMobPacks,
    [...selected],
    normalized.enabledSurfaceBiomes,
    normalized.enabledCavernBiomes
  );
}

export function isSurfaceBiomeEnabled(profile: WorldFeatureProfile, biomeId: SurfaceBiome): boolean {
  return normalizeWorldFeatureProfile(profile).enabledSurfaceBiomes.includes(biomeId);
}

export function setSurfaceBiomeEnabled(
  profile: WorldFeatureProfile,
  biomeId: SurfaceBiome,
  enabled: boolean
): WorldFeatureProfile {
  const normalized = normalizeWorldFeatureProfile(profile);
  const selected = new Set(normalized.enabledSurfaceBiomes);
  if (enabled) selected.add(biomeId);
  else selected.delete(biomeId);
  return createProfile(
    normalized.enabledMobPacks,
    normalized.enabledMechanics,
    [...selected],
    normalized.enabledCavernBiomes
  );
}

export function isCavernBiomeEnabled(profile: WorldFeatureProfile, biomeId: CavernBiome): boolean {
  return normalizeWorldFeatureProfile(profile).enabledCavernBiomes.includes(biomeId);
}

export function setCavernBiomeEnabled(
  profile: WorldFeatureProfile,
  biomeId: CavernBiome,
  enabled: boolean
): WorldFeatureProfile {
  const normalized = normalizeWorldFeatureProfile(profile);
  const selected = new Set(normalized.enabledCavernBiomes);
  if (enabled) selected.add(biomeId);
  else selected.delete(biomeId);
  return createProfile(
    normalized.enabledMobPacks,
    normalized.enabledMechanics,
    normalized.enabledSurfaceBiomes,
    [...selected]
  );
}
