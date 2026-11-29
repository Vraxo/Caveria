import { AudioManager } from '../audio/AudioManager';
import { CONSUMABLE_DEFINITIONS } from '../content/consumables/ConsumableDefinitions';
import type {
  ConsumableActionId,
  ConsumableDefinition,
} from '../content/consumables/ConsumableDefinitions';
import { ItemId } from '../items/Item';
import { PlayerVitals } from '../player/PlayerVitals';
import { StatusEffectManager } from './StatusEffectManager';

export type ConsumableAction = () => void;

/** Resolves declarative consumables to separately registered survival actions. */
export class ConsumableActionRegistry {
  private readonly actions = new Map<ConsumableActionId, ConsumableAction>();
  private readonly disabledActions: ReadonlySet<ConsumableActionId>;

  public constructor(
    private readonly audio: AudioManager,
    disabledActions: readonly ConsumableActionId[] = []
  ) {
    this.disabledActions = new Set(disabledActions);
  }

  public register(id: ConsumableActionId, action: ConsumableAction): this {
    if (this.actions.has(id)) throw new Error(`Duplicate consumable action: ${id}`);
    this.actions.set(id, action);
    return this;
  }

  public consumeDirect(item: ItemId): ConsumableDefinition | null {
    const definition = CONSUMABLE_DEFINITIONS[item];
    if (
      !definition
      || definition.trigger !== 'direct'
      || this.disabledActions.has(definition.action)
    ) return null;
    this.execute(definition);
    return definition;
  }

  public afterFood(item: ItemId): void {
    const definition = CONSUMABLE_DEFINITIONS[item];
    if (
      !definition
      || definition.trigger !== 'after-food'
      || this.disabledActions.has(definition.action)
    ) return;
    this.execute(definition);
  }

  private execute(definition: ConsumableDefinition): void {
    const action = this.actions.get(definition.action);
    if (!action) throw new Error(`Missing consumable action: ${definition.action}`);
    action();
    if (definition.sound === 'drink') this.audio.playDrink();
    else if (definition.sound === 'medicine') this.audio.playMedicineUse();
  }
}

export function createSurvivalConsumableRegistry(
  effects: StatusEffectManager,
  vitals: PlayerVitals,
  audio: AudioManager,
  waterSurvivalEnabled = true
): ConsumableActionRegistry {
  const disabledActions: ConsumableActionId[] = waterSurvivalEnabled
    ? []
    : ['clean-water', 'dirty-water'];
  return new ConsumableActionRegistry(audio, disabledActions)
    .register('healing-poultice', () => {
      if (effects.addEffect('regeneration', 15)) {
        effects.notify('Healing Poultice applied · Regeneration');
      }
    })
    .register('antidote', () => {
      const poisonRemoved = effects.removeEffect('poisoned');
      effects.addEffect('antidote', 120);
      if (effects.enabled) effects.notify('Antidote taken · Poison immunity');
      else if (poisonRemoved) effects.notify('Antidote cured the saved poison effect.');
    })
    .register('warming-stew', () => {
      const hungerRestored = vitals.eat(8, 8);
      const warmthApplied = effects.addEffect('warmth', 180);
      const wellFedApplied = effects.addEffect('well-fed', 120);
      if (warmthApplied || wellFedApplied) {
        effects.notify('Warming Stew · Warmth and Well Fed');
      } else if (hungerRestored) {
        effects.notify('Warming Stew eaten.');
      }
    })
    .register('crystal-tonic', () => {
      vitals.heal(6);
      effects.addEffect('regeneration', 10);
      effects.notify('Crystal Tonic · Health restored');
    })
    .register('crystal-fish-tonic', () => {
      vitals.heal(4);
      if (waterSurvivalEnabled) effects.addEffect('hydrated', 90);
      effects.addEffect('water-breathing', 180);
      effects.notify(effects.enabled
        ? waterSurvivalEnabled
          ? 'Crystal Fish Tonic · Water Breathing and Hydrated'
          : 'Crystal Fish Tonic · Water Breathing'
        : 'Crystal Fish Tonic · Health restored');
    })
    .register('purified-crystal-tonic', () => {
      vitals.heal(10);
      effects.addEffect('regeneration', 18);
      if (waterSurvivalEnabled) effects.addEffect('hydrated', 120);
      effects.notify(effects.enabled
        ? waterSurvivalEnabled
          ? 'Purified Tonic · Strong restoration and Hydrated'
          : 'Purified Tonic · Strong restoration'
        : 'Purified Tonic · Health restored');
    })
    .register('clean-water', () => {
      const hydrated = effects.addEffect('hydrated', 180);
      effects.notify(hydrated ? 'Clean water · Hydrated' : 'Clean water consumed.');
    })
    .register('dirty-water', () => {
      if (!effects.enabled) {
        effects.notify('Dirty water consumed.');
        return;
      }
      effects.addEffect('hydrated', 90);
      effects.addEffect('nausea', 25);
      if (Math.random() < 0.35) effects.poison(14);
      else effects.notify('Dirty water · Hydrated, but nauseous');
    })
    .register('cave-stew', () => {
      if (effects.addEffect('well-fed', 120)) {
        effects.notify('Well Fed · Natural recovery improved');
      }
    })
    .register('dried-cave-berries', () => effects.addEffect('well-fed', 45))
    .register('smoked-cave-shroom', () => effects.addEffect('warmth', 45))
    .register('blighted-fish', () => {
      effects.addEffect('nausea', 35);
      effects.poison(18);
    });
}
