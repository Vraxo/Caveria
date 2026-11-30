import { MECHANIC_IDS, type MechanicId } from '../features/WorldFeatureProfile';

/** The create-world menu owns the `world-` DOM namespace. */
const MENU_ID_PREFIX = 'world-';

/**
 * DOM id of a mechanic's world-creation checkbox: `world-<mechanic>-input`.
 *
 * Mechanic ids are a save-format concern and one of them (`world-ambience`) already reads as a DOM
 * id, so the prefix is only added when it is not already there rather than producing
 * `world-world-ambience-input`. The world presets key off these same ids, so the rule lives here
 * instead of being re-spelled at each call site.
 */
export function worldMechanicInputId(id: MechanicId): string {
  const local = id.startsWith(MENU_ID_PREFIX) ? id.slice(MENU_ID_PREFIX.length) : id;
  return `${MENU_ID_PREFIX}${local}-input`;
}

export interface WorldMechanicControl {
  readonly id: MechanicId;
  readonly elementId: string;
}

/**
 * One control per mechanic, derived from `MECHANIC_IDS` so a new mechanic cannot ship without a
 * checkbox read (the read would be undefined at runtime). `tests/ui/WorldMechanicControls.test.ts`
 * guards the other half: that every one of these ids actually exists in `index.html`.
 */
export const WORLD_MECHANIC_CONTROLS: readonly WorldMechanicControl[] = MECHANIC_IDS.map((id) => ({
  id,
  elementId: worldMechanicInputId(id),
}));
