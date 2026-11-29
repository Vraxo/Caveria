import { describe, expect, it } from 'vitest';
import {
  getPresetCheckboxValue,
  getWorldPresetDescription,
} from '../../src/ui/WorldCreationPresets';

const checkboxIds = [
  'world-biome-desert-input',
  'world-temperature-input',
  'world-water-survival-input',
  'world-weather-input',
  'world-hunger-input',
  'world-air-survival-input',
  'world-fall-damage-input',
  'world-desert-wildlife-input',
  'world-fishing-input',
  'world-farming-input',
  'world-beds-input',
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
    ]);

    for (const checkboxId of checkboxIds) {
      expect(getPresetCheckboxValue('relaxed', checkboxId, false)).toBe(
        !relaxedOffIds.has(checkboxId)
      );
    }
    expect(getWorldPresetDescription('relaxed')).toContain('disables temperature');
  });

  it('preserves manual values for Custom', () => {
    expect(getPresetCheckboxValue('custom', 'world-hunger-input', false)).toBe(false);
    expect(getPresetCheckboxValue('custom', 'world-fishing-input', true)).toBe(true);
    expect(getWorldPresetDescription('custom')).toContain('preserves your current choices');
  });
});
