import { AudioManager } from '../audio/AudioManager';
import { BLOCKS } from '../content/BlockRegistry';
import {
  STATUS_EFFECT_DEFINITIONS,
  StatusEffectId,
  StatusEffectSnapshot,
} from '../content/effects/StatusEffectDefinitions';

export type { StatusEffectId, StatusEffectSnapshot } from '../content/effects/StatusEffectDefinitions';
import { Player } from '../player/Player';
import { PlayerVitals } from '../player/PlayerVitals';
import type { TemperatureSystem } from './TemperatureSystem';
import type { WaterQuality } from './WaterQuality';
import { World } from '../world/World';

/** Timed survival effects, medicine consumption, cold exposure, and contact hazards. */
export class StatusEffectManager {
  private readonly effects = new Map<StatusEffectId, number>();
  private poisonTick = 1.5;
  private healingTick = 2;
  private wellFedTick = 5;
  private hazardTick = 0;
  private severeColdSeconds = 0;
  private elapsed = 0;
  private readonly hudEl = document.getElementById('status-effects')!;
  private readonly messageEl = document.getElementById('survival-message')!;
  private messageTimer = 0;

  constructor(
    private readonly world: World,
    private readonly player: Player,
    private readonly vitals: PlayerVitals,
    private temperature: TemperatureSystem | null,
    private readonly audio: AudioManager,
    snapshots: StatusEffectSnapshot[] | undefined,
    private readonly hydrationEnabled = true,
    private readonly effectsEnabled = true
  ) {
    for (const effect of snapshots ?? []) {
      if (this.effectsEnabled && effect.id === 'hydrated' && !this.hydrationEnabled) continue;
      this.effects.set(effect.id, effect.remaining);
    }
    this.render();
  }

  public get enabled(): boolean { return this.effectsEnabled; }

  public attachTemperature(temperature: TemperatureSystem): void {
    this.temperature = temperature;
  }

  public update(dt: number, creativeMode: boolean): void {
    if (!this.effectsEnabled) {
      this.temperature?.setStatusModifiers(0, 0, false);
      this.vitals.setExhaustionMultiplier(1);
      this.vitals.setUnderwaterAirDrainMultiplier(1);
      if (!creativeMode) this.updateContactHazards(dt);
      this.updateMessageTimer(dt);
      this.render();
      return;
    }

    this.elapsed += dt;
    for (const [id, remaining] of this.effects) {
      const next = remaining - dt;
      if (next <= 0) this.effects.delete(id);
      else this.effects.set(id, next);
    }

    const hydrated = this.hydrationEnabled && this.has('hydrated');
    this.temperature?.setStatusModifiers(
      this.has('warmth') ? 18 : 0,
      this.has('warmth') ? 0.65 : 0,
      hydrated
    );
    this.vitals.setExhaustionMultiplier(hydrated ? 0.72 : 1);
    this.vitals.setUnderwaterAirDrainMultiplier(this.has('water-breathing') ? 0.2 : 1);

    if (!creativeMode) {
      if (this.temperature) this.updateColdExposure(dt);
      this.updatePeriodicEffects(dt);
      this.updateContactHazards(dt);
    }
    this.updateMessageTimer(dt);
    this.render();
  }

  public drinkWater(quality: WaterQuality): void {
    if (!this.hydrationEnabled) return;
    if (!this.effectsEnabled) {
      this.audio.playDrink();
      this.notify('Water consumed · Status effects are disabled');
      return;
    }
    const hydratedSeconds = quality === 'fresh' ? 140 : quality === 'murky' ? 80 : 50;
    this.addEffect('hydrated', hydratedSeconds);
    if (quality === 'murky') {
      this.addEffect('nausea', 20);
      if (Math.random() < 0.25) this.poison(12);
      else this.notify('Murky water · Hydrated, but nauseous');
    } else if (quality === 'tainted') {
      this.addEffect('nausea', 35);
      if (Math.random() < 0.65) this.poison(18);
      else this.notify('Tainted water · You feel sick');
    } else {
      this.notify('Fresh water · Hydrated');
    }
    this.audio.playDrink();
  }

  public poison(seconds: number): boolean {
    if (!this.effectsEnabled) return false;
    if (this.has('antidote')) {
      this.notify('Antidote neutralized the poison.');
      return false;
    }
    this.addEffect('poisoned', seconds);
    this.notify('Poisoned! Use an Antidote.');
    return true;
  }

  public get movementMultiplier(): number {
    return (this.has('chilled') ? 0.82 : 1) * (this.has('nausea') ? 0.9 : 1);
  }
  public get miningMultiplier(): number { return this.has('chilled') ? 0.72 : 1; }
  public get cameraSway(): number {
    return this.has('nausea') ? Math.sin(this.elapsed * 2.1) * 0.018 + Math.sin(this.elapsed * 0.73) * 0.01 : 0;
  }
  public has(id: StatusEffectId): boolean {
    return this.effectsEnabled
      && (id !== 'hydrated' || this.hydrationEnabled)
      && (this.effects.get(id) ?? 0) > 0;
  }
  public removeEffect(id: StatusEffectId): boolean { return this.effects.delete(id); }

  public snapshots(): StatusEffectSnapshot[] {
    return [...this.effects].map(([id, remaining]) => ({ id, remaining }));
  }

  public addEffect(id: StatusEffectId, seconds: number): boolean {
    if (!this.effectsEnabled || (id === 'hydrated' && !this.hydrationEnabled)) return false;
    this.effects.set(id, Math.max(this.effects.get(id) ?? 0, seconds));
    return true;
  }

  private updateMessageTimer(dt: number): void {
    if (this.messageTimer <= 0) return;
    this.messageTimer -= dt;
    if (this.messageTimer <= 0) this.messageEl.classList.remove('visible');
  }

  private updateColdExposure(dt: number): void {
    if (this.temperature && this.temperature.temperature < 20 && !this.has('warmth')) {
      this.severeColdSeconds += dt;
      if (this.severeColdSeconds >= 8) {
        this.addEffect('chilled', 12);
        this.severeColdSeconds = 0;
      }
    } else {
      this.severeColdSeconds = Math.max(0, this.severeColdSeconds - dt * 2);
    }
  }

  private updatePeriodicEffects(dt: number): void {
    if (this.has('poisoned')) {
      this.poisonTick -= dt;
      if (this.poisonTick <= 0) {
        this.poisonTick = 2.2;
        this.vitals.damageNonLethal(1, 'poison');
      }
    } else this.poisonTick = 1.5;

    if (this.has('regeneration')) {
      this.healingTick -= dt;
      if (this.healingTick <= 0) {
        this.healingTick = 2;
        this.vitals.heal(1);
      }
    } else this.healingTick = 2;

    const hungerSatisfied = this.vitals.hungerMechanicsEnabled === false || this.vitals.hunger >= 12;
    if (this.has('well-fed') && hungerSatisfied) {
      this.wellFedTick -= dt;
      if (this.wellFedTick <= 0) {
        this.wellFedTick = 5;
        if (this.vitals.heal(1)) this.vitals.addExhaustion(0.65);
      }
    } else this.wellFedTick = 5;
  }

  private updateContactHazards(dt: number): void {
    this.hazardTick = Math.max(0, this.hazardTick - dt);
    if (this.hazardTick > 0) return;
    const x = this.player.position.x;
    const y = this.player.position.y;
    const z = this.player.position.z;
    for (const ox of [-0.28, 0.28]) for (const oz of [-0.28, 0.28]) {
      const lower = this.world.getBlock(x + ox, y + 0.2, z + oz);
      const upper = this.world.getBlock(x + ox, y + 1.2, z + oz);
      const damage = Math.max(BLOCKS[lower].contactDamage ?? 0, BLOCKS[upper].contactDamage ?? 0);
      if (damage > 0) {
        this.hazardTick = 1;
        this.vitals.damage(damage, 'environment');
        return;
      }
    }
  }

  public notify(message: string): void {
    this.messageEl.textContent = message;
    this.messageEl.classList.add('visible');
    this.messageTimer = 3.2;
  }

  private render(): void {
    this.hudEl.replaceChildren();
    if (this.effectsEnabled) {
      for (const [id, remaining] of this.effects) {
        const info = STATUS_EFFECT_DEFINITIONS[id];
        const effect = document.createElement('div');
        effect.className = `status-effect ${info.beneficial ? 'beneficial' : 'harmful'}`;
        effect.textContent = `${info.icon} ${info.name} ${Math.ceil(remaining)}s`;
        this.hudEl.append(effect);
      }
    }
    this.hudEl.classList.toggle('hidden', !this.effectsEnabled || this.effects.size === 0);
  }
}
