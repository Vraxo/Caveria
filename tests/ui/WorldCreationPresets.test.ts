import { describe, expect, it } from 'vitest';
import {
  getPresetCheckboxValue,
  getWorldPresetDescription,
} from '../../src/ui/WorldCreationPresets';

const checkboxIds = [
  'world-biome-desert-input',
  'world-biome-snowy-taiga-input',
  'world-biome-alpine-input',
  'world-biome-oak-forest-input',
  'world-biome-lush-cavern-input',
  'world-biome-geode-cavern-input',
  'world-temperature-input',
  'world-water-survival-input',
  'world-weather-input',
  'world-day-night-input',
  'world-hunger-input',
  'world-air-survival-input',
  'world-fall-damage-input',
  'world-status-effects-input',
  'world-desert-wildlife-input',
  'world-surface-wildlife-input',
  'world-cavern-creatures-input',
  'world-combat-input',
  'world-fishing-input',
  'world-farming-input',
  'world-beds-input',
  'world-crafting-input',
  'world-chest-storage-input',
  'world-creative-mode-input',
  'world-loot-drops-input',
  'world-ambience-input',
];

describe('world creation presets', () => {
  it('enables all options for Standard Survival', () => {
    for (const checkboxId of checkboxIds) {
      expect(getPresetCheckboxValue('standard', checkboxId, false)).toBe(true);
    }
    expect(getWorldPresetDescription('standard')).toContain('Standard Survival');
  });

  it('keeps content and activities while easing the five survival penalties in Relaxed', () => {
    const relaxedOffIds = new Set([
      'world-temperature-input',
      'world-water-survival-input',
      'world-hunger-input',
      'world-air-survival-input',
      'world-fall-damage-input',
      'world-combat-input',
    ]);

    for (const checkboxId of checkboxIds) {
      expect(getPresetCheckboxValue('relaxed', checkboxId, false)).toBe(
        !relaxedOffIds.has(checkboxId)
      );
    }
    expect(getWorldPresetDescription('relaxed')).toContain('disables creature combat');
    expect(getWorldPresetDescription('relaxed')).toContain('crafting, storage, and Creative access');
  });

  it('preserves manual values for Custom', () => {
    expect(getPresetCheckboxValue('custom', 'world-hunger-input', false)).toBe(false);
    expect(getPresetCheckboxValue('custom', 'world-fishing-input', true)).toBe(true);
    expect(getWorldPresetDescription('custom')).toContain('preserves your current choices');
  });
});
