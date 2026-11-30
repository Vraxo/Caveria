import * as THREE from 'three';
import { AudioManager } from '../../audio/AudioManager';
import { BLOCKS } from '../../content/BlockRegistry';
import { ItemId, createStack, getFoodStats } from '../../items/Item';
import { Player } from '../../player/Player';
import { PlayerVitals } from '../../player/PlayerVitals';
import { ConsumableActionRegistry } from '../ConsumableActionRegistry';
import type { FarmUseResult } from '../FarmingManager';
import type { FishingManager } from '../FishingManager';
import type { WaterSurvivalSystem } from '../WaterSurvivalSystem';
import { BlockUseBehaviorRegistry } from './BlockBehaviorRegistry';
import { UseInteractionRegistry } from './UseInteractionRegistry';

interface DefaultUseHandlerDependencies {
  player: Player;
  vitals: PlayerVitals;
  audio: AudioManager;
  getFishing: () => FishingManager | null;
  getWaterSurvival: () => WaterSurvivalSystem | null;
  consumables: ConsumableActionRegistry;
  blockUse: BlockUseBehaviorRegistry;
  onUseFarm: (x: number, y: number, z: number, held: ItemId | null) => FarmUseResult;
  /** Moves the navigation waypoint to the player's feet; false when navigation is off. */
  onSetWaypoint: () => boolean;
}

export function createDefaultUseRegistry(
  deps: DefaultUseHandlerDependencies
): UseInteractionRegistry {
  const registry = new UseInteractionRegistry();

  registry.register((context) => {
    if (context.held?.id !== ItemId.FishingRod) return null;
    const fishing = deps.getFishing();
    if (!fishing) return null;
    const fishingResult = fishing.use(
      deps.player.getEyePosition(),
      deps.player.getForwardDirection()
    );
    let worldDrop;
    if (fishingResult.catchStack && fishingResult.catchPosition) {
      const travelTime = 0.7;
      const dropDrag = -Math.log(0.18);
      const dragTravel = (1 - Math.exp(-dropDrag * travelTime)) / dropDrag;
      const velocity = deps.player.getEyePosition()
        .sub(fishingResult.catchPosition)
        .multiplyScalar(1 / dragTravel);
      velocity.y += 10 * travelTime;
      worldDrop = {
        position: fishingResult.catchPosition.clone().add(new THREE.Vector3(0, 0.25, 0)),
        stack: fishingResult.catchStack,
        velocity,
        pickupDelay: 0.3,
      };
    }
    return {
      damageHeld: fishingResult.rodWear && !context.creativeMode,
      exhaustion: fishingResult.rodWear && !context.creativeMode ? 0.025 : 0,
      animation: 'place',
      worldDrop,
    };
  });

  registry.register((context) => {
    if (context.held?.id !== ItemId.WaypointBeacon) return null;
    if (!deps.onSetWaypoint()) return null;
    return { animation: 'place' };
  });

  registry.register((context) => {
    if (!context.allowWorldUse || !context.sneaking) return null;
    const waterSurvival = deps.getWaterSurvival();
    if (!waterSurvival) return null;
    if (context.waterHit && !context.held) {
      waterSurvival.drinkSource(
        context.waterHit.blockX,
        context.waterHit.blockY,
        context.waterHit.blockZ
      );
      return { animation: 'place' };
    }
    if (context.waterHit && context.held?.id === ItemId.GlassBottle) {
      const item = waterSurvival.fillBottle(
        context.waterHit.blockX,
        context.waterHit.blockY,
        context.waterHit.blockZ
      );
      return {
        consumeHeld: !context.creativeMode,
        inventoryItem: createStack(item),
        animation: 'place',
      };
    }
    if (!context.waterHit && context.held?.id === ItemId.GlassBottle) {
      const item = waterSurvival.collectRain();
      if (item !== null) {
        return {
          consumeHeld: !context.creativeMode,
          inventoryItem: createStack(item),
          animation: 'place',
        };
      }
    }
    return null;
  });

  registry.register((context) => {
    if (!context.allowWorldUse || !context.hit || context.sneaking) return null;
    const result = deps.onUseFarm(
      context.hit.blockX,
      context.hit.blockY,
      context.hit.blockZ,
      context.held?.id ?? null
    );
    if (result === 'none') return null;
    deps.audio.playFarmAction(result);
    return {
      consumeHeld: !context.creativeMode && result === 'planted',
      damageHeld: !context.creativeMode && result === 'tilled',
      animation: 'place',
      refreshTarget: true,
    };
  });

  registry.register((context) => {
    if (!context.allowWorldUse || !context.hit || context.sneaking) return null;
    const behavior = BLOCKS[context.hit.blockId].useBehavior;
    return deps.blockUse.execute(behavior, context.hit) ? {} : null;
  });

  registry.register((context) => {
    if (!context.held) return null;
    const definition = deps.consumables.consumeDirect(context.held.id);
    if (!definition) return null;
    return {
      consumeHeld: !context.creativeMode,
      returnedItem: context.creativeMode ? undefined : definition.returnedItem,
      cooldown: definition.cooldownSeconds,
      animation: 'place',
    };
  });

  registry.register((context) => {
    const food = getFoodStats(context.held);
    if (!context.held || !food) return null;
    if (context.foodCooldown > 0) return {};
    if (!deps.vitals.eat(food.nutrition, food.saturation)) return null;
    deps.audio.playEat();
    deps.consumables.afterFood(context.held.id);
    return {
      consumeHeld: !context.creativeMode,
      cooldown: 0.55,
      animation: 'place',
    };
  });

  return registry;
}
