import {
  isMobPackEnabled,
  type MobPackId,
  type WorldFeatureProfile,
} from './WorldFeatureProfile';

/** Loads a pack only when selected; null distinguishes a disabled pack from an empty pack. */
export async function loadMobPackIfEnabled<TBehavior>(
  profile: WorldFeatureProfile,
  packId: MobPackId,
  createPack: () => Promise<ReadonlyArray<TBehavior>>
): Promise<ReadonlyArray<TBehavior> | null> {
  if (!isMobPackEnabled(profile, packId)) return null;
  return createPack();
}

/** Constructs and registers a pack only when the world's profile enables it. */
export async function initializeMobPackIfEnabled<TBehavior>(
  profile: WorldFeatureProfile,
  packId: MobPackId,
  createPack: () => Promise<ReadonlyArray<TBehavior>>,
  register: (behavior: TBehavior) => void
): Promise<boolean> {
  const behaviors = await loadMobPackIfEnabled(profile, packId, createPack);
  if (behaviors === null) return false;
  for (const behavior of behaviors) register(behavior);
  return true;
}
