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

export const WORLD_FEATURE_PROFILE_VERSION = 21 as const;

export const MOB_PACK_IDS = [
  'desert-wildlife',
  'surface-wildlife',
  'cavern-creatures',
] as const;
export type MobPackId = typeof MOB_PACK_IDS[number];

export const MECHANIC_IDS = [
  'temperature', 'water-survival', 'weather', 'fishing', 'farming', 'beds', 'hunger', 'air-survival',
  'fall-damage', 'day-night', 'combat', 'crafting', 'chest-storage', 'creative-mode',
  'status-effects', 'loot-drops', 'world-ambience', 'structures', 'keep-inventory', 'advancements',
  'navigation',
  'trading',
  'enchanting',
  'bosses',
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
const V11_MECHANIC_IDS = [...V10_MECHANIC_IDS, 'fall-damage'] as const;
const V12_MECHANIC_IDS = [...V11_MECHANIC_IDS, 'day-night', 'combat'] as const;
const V13_MECHANIC_IDS = [...V12_MECHANIC_IDS, 'crafting', 'chest-storage', 'creative-mode'] as const;
const V14_MECHANIC_IDS = [
  ...V13_MECHANIC_IDS, 'status-effects', 'loot-drops', 'world-ambience',
] as const;
const V15_MECHANIC_IDS = [...V14_MECHANIC_IDS, 'structures'] as const;
const V16_MECHANIC_IDS = [...V15_MECHANIC_IDS, 'keep-inventory'] as const;
const V17_MECHANIC_IDS = [...V16_MECHANIC_IDS, 'advancements'] as const;
const V18_MECHANIC_IDS = [...V17_MECHANIC_IDS, 'navigation'] as const;
const V19_MECHANIC_IDS = [...V18_MECHANIC_IDS, 'trading'] as const;
const V20_MECHANIC_IDS = [...V19_MECHANIC_IDS, 'enchanting'] as const;
const PRE_V12_MOB_PACK_IDS = ['desert-wildlife'] as const;
const NEW_MOB_PACK_IDS = ['surface-wildlife', 'cavern-creatures'] as const;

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

/** Older profiles did not know the core animal and cavern packs; keep those groups enabled by default. */
function migrateMobPacks(value: unknown): MobPackId[] {
  return [
    ...filterIds(value, PRE_V12_MOB_PACK_IDS),
    ...NEW_MOB_PACK_IDS,
  ];
}

function migrateMechanics(
  value: unknown,
  knownMechanics: readonly MechanicId[]
): MechanicId[] {
  const previous = Array.isArray(value)
    ? filterIds(value, knownMechanics)
    : [...knownMechanics];
  const introducedLater = MECHANIC_IDS.filter(
    (mechanic) => !(knownMechanics as readonly string[]).includes(mechanic)
  );
  return [...previous, ...introducedLater];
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
    return createProfile(migrateMobPacks(profile.enabledMobPacks), MECHANIC_IDS);
  }

  // Profile v2 knew temperature; preserve its choice and default every newer feature on.
  if (profile.version === 2 && Array.isArray(profile.enabledMobPacks)) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V2_MECHANIC_IDS)
    );
  }

  // Profile v3 knew water survival; preserve its choices and default newer features on.
  if (
    profile.version === 3
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V3_MECHANIC_IDS)
    );
  }

  // Profile v4 selected biomes; preserve its choices and default newer features on.
  if (
    profile.version === 4
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V4_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v5 had biomes and weather; preserve its choices and default newer features on.
  if (
    profile.version === 5
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V5_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v6 added fishing; preserve its choices and default newer features on.
  if (
    profile.version === 6
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V6_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v7 had farming; preserve its choices and default newer features on.
  if (
    profile.version === 7
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V7_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v8 added beds; preserve its choices and default newer features on.
  if (
    profile.version === 8
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V8_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v9 added hunger; preserve its choices and default newer features on.
  if (
    profile.version === 9
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V9_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v10 added air survival; preserve its choices and default newer features on.
  if (
    profile.version === 10
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V10_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v11 added fall damage; keep prior selections and enable new pack/system defaults.
  if (
    profile.version === 11
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      migrateMobPacks(profile.enabledMobPacks),
      migrateMechanics(profile.enabledMechanics, V11_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v12 added day/night and combat; preserve its selections and enable new world rules.
  if (
    profile.version === 12
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V12_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v13 added crafting, chest storage, and Creative mode; preserve those choices and
  // enable status effects, loot drops, and world ambience for older worlds by default.
  if (
    profile.version === 13
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V13_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v14 added status effects, loot drops, and world ambience; preserve those choices and
  // enable structures for older worlds by default.
  if (
    profile.version === 14
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V14_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v15 added structures; preserve those choices and enable keep-inventory by default.
  if (
    profile.version === 15
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V15_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v16 added keep-inventory; preserve those choices and enable advancements by default.
  if (
    profile.version === 16
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V16_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v17 added advancements; preserve those choices and enable navigation by default.
  if (
    profile.version === 17
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V17_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v18 added navigation; preserve those choices and enable trading by default.
  if (
    profile.version === 18
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V18_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v19 added wanderer trading; preserve those choices and enable enchanting by default.
  if (
    profile.version === 19
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V19_MECHANIC_IDS),
      profile.enabledSurfaceBiomes,
      profile.enabledCavernBiomes
    );
  }

  // Profile v20 added enchanting; preserve those choices and enable bosses by default.
  if (
    profile.version === 20
    && Array.isArray(profile.enabledMobPacks)
    && Array.isArray(profile.enabledMechanics)
    && Array.isArray(profile.enabledSurfaceBiomes)
    && Array.isArray(profile.enabledCavernBiomes)
  ) {
    return createProfile(
      filterIds(profile.enabledMobPacks, MOB_PACK_IDS),
      migrateMechanics(profile.enabledMechanics, V20_MECHANIC_IDS),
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
  const parsedMobPacks = parseList(params.get('mobPacks'), MOB_PACK_IDS);
  const migratedMobPacks = migrateMobPacks(parsedMobPacks);
  const surfaceBiomes = parseList(params.get('surfaceBiomes'), SURFACE_BIOMES);
  const cavernBiomes = parseList(params.get('cavernBiomes'), CAVERN_BIOMES);
  const migratedMechanics = (known: readonly MechanicId[]): MechanicId[] =>
    migrateMechanics(parseList(params.get('mechanics'), known), known);

  if (requestedVersion === null) {
    // URLs from v1 had mobPacks only; v2 URLs added mechanics but no explicit schema version.
    return createProfile(
      migratedMobPacks,
      params.has('mechanics') ? migratedMechanics(V2_MECHANIC_IDS) : MECHANIC_IDS
    );
  }

  const version = Number(requestedVersion);
  if (version === 1) return createProfile(migratedMobPacks, MECHANIC_IDS);
  if (version === 2) return createProfile(migratedMobPacks, migratedMechanics(V2_MECHANIC_IDS));
  if (version === 3) return createProfile(migratedMobPacks, migratedMechanics(V3_MECHANIC_IDS));
  if (version === 4) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V4_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 5) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V5_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 6) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V6_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 7) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V7_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 8) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V8_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 9) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V9_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 10) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V10_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 11) {
    return createProfile(
      migratedMobPacks,
      migratedMechanics(V11_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 12) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V12_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 13) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V13_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 14) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V14_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 15) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V15_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 16) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V16_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 17) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V17_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 18) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V18_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 19) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V19_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version === 20) {
    return createProfile(
      filterIds(parsedMobPacks, MOB_PACK_IDS),
      migratedMechanics(V20_MECHANIC_IDS),
      surfaceBiomes,
      cavernBiomes
    );
  }
  if (version !== WORLD_FEATURE_PROFILE_VERSION) return DEFAULT_WORLD_FEATURE_PROFILE;

  return createProfile(
    parsedMobPacks,
    parseList(params.get('mechanics'), MECHANIC_IDS),
    surfaceBiomes,
    cavernBiomes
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
