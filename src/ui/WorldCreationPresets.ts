import type { MechanicId } from '../features/WorldFeatureProfile';
import { worldMechanicInputId } from './WorldMechanicControls';

export type WorldCreationPreset = 'standard' | 'relaxed' | 'custom';

/**
 * Survival penalties the Relaxed preset turns off, expressed as mechanic ids so the checkbox-id
 * convention stays in `WorldMechanicControls`.
 */
const RELAXED_DISABLED_MECHANICS = [
  'temperature',
  'water-survival',
  'hunger',
  'air-survival',
  'fall-damage',
  'combat',
] as const satisfies readonly MechanicId[];

const RELAXED_DISABLED_OPTION_IDS = new Set<string>(
  RELAXED_DISABLED_MECHANICS.map(worldMechanicInputId)
);

/** Returns the checked state a preset assigns to one world-creation checkbox. */
export function getPresetCheckboxValue(
  preset: WorldCreationPreset,
  checkboxId: string,
  currentValue: boolean
): boolean {
  if (preset === 'custom') return currentValue;
  if (preset === 'standard') return true;
  return !RELAXED_DISABLED_OPTION_IDS.has(checkboxId);
}

export function getWorldPresetDescription(preset: WorldCreationPreset): string {
  switch (preset) {
    case 'standard':
      return 'Standard Survival: all optional biomes and gameplay systems are enabled.';
    case 'relaxed':
      return 'Relaxed: keeps biomes, day and night, wildlife, weather, activities, crafting, storage, and Creative access; disables creature combat, temperature, water needs, hunger, air loss, and fall damage.';
    case 'custom':
      return 'Custom: preserves your current choices. Editing any option switches to this preset.';
  }
}
