import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MECHANIC_IDS, MOB_PACK_IDS, type MechanicId } from '../../src/features/WorldFeatureProfile';
import { getPresetCheckboxValue } from '../../src/ui/WorldCreationPresets';
import {
  WORLD_MECHANIC_CONTROLS,
  worldMechanicInputId,
} from '../../src/ui/WorldMechanicControls';

const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

/** Every world-creation checkbox id in the page. */
function worldInputIds(): string[] {
  return Array.from(indexHtml.matchAll(/id="(world-[a-z0-9-]+-input)"/g), (match) => match[1]);
}

/** Checkboxes that live in the create-world menu but are not mechanics. */
const NON_MECHANIC_INPUT_IDS = new Set([
  'world-name-input',
  'world-seed-input',
  ...MOB_PACK_IDS.map((id) => `world-${id}-input`),
  'world-biome-desert-input',
  'world-biome-snowy-taiga-input',
  'world-biome-alpine-input',
  'world-biome-oak-forest-input',
  'world-biome-lush-cavern-input',
  'world-biome-geode-cavern-input',
]);

describe('world mechanic controls', () => {
  it('prefixes the menu namespace exactly once', () => {
    expect(worldMechanicInputId('temperature')).toBe('world-temperature-input');
    // `world-ambience` already starts with the menu prefix; it must not become world-world-ambience.
    expect(worldMechanicInputId('world-ambience')).toBe('world-ambience-input');
    for (const control of WORLD_MECHANIC_CONTROLS) {
      expect(control.elementId.startsWith('world-world-')).toBe(false);
    }
  });

  it('has exactly one checkbox wired per mechanic', () => {
    expect(WORLD_MECHANIC_CONTROLS.map((control) => control.id)).toEqual([...MECHANIC_IDS]);
    expect(new Set(WORLD_MECHANIC_CONTROLS.map((control) => control.elementId)).size).toBe(
      WORLD_MECHANIC_CONTROLS.length
    );
    expect(WORLD_MECHANIC_CONTROLS.map((control) => control.elementId)).toEqual(
      MECHANIC_IDS.map(worldMechanicInputId)
    );
  });

  it('finds a matching control in index.html for every mechanic', () => {
    const present = new Set(worldInputIds());
    const missing = WORLD_MECHANIC_CONTROLS
      .filter((control) => !present.has(control.elementId))
      .map((control) => control.elementId);

    expect(missing, `index.html is missing a world-creation checkbox for: ${missing.join(', ')}`).toEqual([]);
  });

  it('leaves no mechanic checkbox in index.html without a mechanic behind it', () => {
    const claimed = new Set(WORLD_MECHANIC_CONTROLS.map((control) => control.elementId));
    const orphans = worldInputIds().filter(
      (id) => !claimed.has(id) && !NON_MECHANIC_INPUT_IDS.has(id)
    );

    expect(orphans, `checkbox without a mechanic id: ${orphans.join(', ')}`).toEqual([]);
  });

  it('keeps the Relaxed preset expressed in mechanic ids', () => {
    // Docs, tests, and the profile contract all describe this set of six survival penalties.
    const relaxedDisabled: MechanicId[] = [
      'temperature',
      'water-survival',
      'hunger',
      'air-survival',
      'fall-damage',
      'combat',
    ];

    for (const id of MECHANIC_IDS) {
      const value = getPresetCheckboxValue('relaxed', worldMechanicInputId(id), true);
      expect(value, `${id} under the Relaxed preset`).toBe(!relaxedDisabled.includes(id));
    }

    // Standard and Custom stay independent of the id convention.
    for (const id of MECHANIC_IDS) {
      expect(getPresetCheckboxValue('standard', worldMechanicInputId(id), false)).toBe(true);
      expect(getPresetCheckboxValue('custom', worldMechanicInputId(id), false)).toBe(false);
    }
  });
});
