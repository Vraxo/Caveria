import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { BlockId } from '../content/BlockId';
import { rollMobLoot } from '../content/loot/MobLoot';
import { MOB_DEFINITIONS, WANDERER_ID } from '../content/mobs/MobDefinitions';
import { ItemStack } from '../items/Item';
import { Player } from '../player/Player';
import { BreakParticles } from '../rendering/BreakParticles';
import { DroppedItemManager } from '../rendering/DroppedItems';
import type { StructurePlacer } from '../Structures/StructurePlacer';
import { World } from '../world/World';
import {
  findGroundMobSpawn,
  MovementIntent,
  moveGroundMob,
} from '../entities/MobMechanics';
import {
  MobEntity,
  MobInteractionResult,
  MobRuntime,
  MobSpeciesBehavior,
  MobTag,
  SavedMobSnapshot,
} from '../entities/MobTypes';
import { findNearestRuinSite } from './SettlementSites';
import {
  advanceRestock,
  applyHaggle,
  createHaggleState,
  createStockState,
  haggleGiveCount,
  isTradeTableId,
  pickTradeTable,
  recordSale,
  sanitizeHaggleState,
  sanitizeStockState,
  TRADE_TABLES,
  type HaggleState,
  type TradeSession,
  type TradeStockState,
} from './TradeTables';
import {
  createWandererVisual,
  disposeWandererVisual,
  updateWandererVisual,
  WandererVisual,
} from './WandererVisual';

type WandererActivity = 'idle' | 'wandering' | 'fleeing-player';

interface WandererState {
  activity: WandererActivity;
  activityTimer: number;
  facingAngle: number;
  tradeTable: string;
  /** Per-NPC offer stock; refills TRADE_RESTOCK_SECONDS after a sellout. */
  stock: TradeStockState;
  /** Per-NPC standing discount + haggle attempts; attempts refill with stock. */
  haggle: HaggleState;
}

type WandererEntity = MobEntity<WandererState, WandererVisual>;

interface PlayerRelation {
  awayX: number;
  awayZ: number;
  distance: number;
}

const DEFINITION = MOB_DEFINITIONS[WANDERER_ID];

const INITIAL_SPAWN_DELAY = 3;
const SITE_SEARCH_DISTANCE = 110;
const SPAWN_ATTEMPTS = 16;
const SPAWN_MINIMUM_RADIUS = 12;
const SPAWN_RADIUS_VARIANCE = 16;
const SPAWN_SCAN_ABOVE = 12;
const SPAWN_SCAN_BELOW = 24;
const MINIMUM_SPAWN_SPACING = 6;
const WANDER_SPEED = 0.62;
const FLEE_SPEED = 2.05;
const MOVEMENT_RESPONSE = 5.5;
const FLEE_SECONDS_MIN = 3.5;
const FLEE_SECONDS_VARIANCE = 2.5;
const FACE_PLAYER_DISTANCE = 7;
const HURT_INVULNERABILITY_SECONDS = 0.3;

const BODY_SHAPE = { radius: DEFINITION.radius, height: DEFINITION.height };

const NO_MOVEMENT: MovementIntent = { directionX: 0, directionZ: 0, speed: 0 };

/**
 * Settlement NPC behavior. Spawns only near generated surface ruins (structure
 * dependency), idles/wanders around its site, opens a typed trade table when
 * interacted with, and flees briefly after being hurt.
 *
 * Frame order: spawn scheduling → despawn check → timers → sensing → behavior
 * → movement → animation.
 */
export class WandererSpecies implements MobSpeciesBehavior<WandererState, WandererVisual> {
  public readonly species = WANDERER_ID;
  public readonly name = DEFINITION.name;
  public readonly tags: ReadonlySet<MobTag> = new Set(DEFINITION.tags);
  public readonly maxHealth = DEFINITION.maxHealth;
  public readonly radius = DEFINITION.radius;
  public readonly height = DEFINITION.height;
  public readonly hurtInvulnerabilitySeconds = HURT_INVULNERABILITY_SECONDS;

  private spawnTimer = INITIAL_SPAWN_DELAY;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly world: World,
    private readonly player: Player,
    private readonly drops: DroppedItemManager,
    private readonly particles: BreakParticles,
    private readonly audio: AudioManager,
    private readonly getStructurePlacer: () => StructurePlacer | null,
    private readonly onOpenTrade: (session: TradeSession) => void
  ) {}

  // ---- Public species contract ------------------------------------------------

  public updateSpawning(dt: number, runtime: MobRuntime): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    this.spawnTimer = DEFINITION.spawnDelay.minimum
      + Math.random() * DEFINITION.spawnDelay.variance;
    this.trySpawn(runtime);
  }

  public update(wanderer: WandererEntity, dt: number, runtime: MobRuntime): void {
    wanderer.state.activityTimer -= dt;
    advanceRestock(
      wanderer.state.stock,
      TRADE_TABLES[wanderer.state.tradeTable] ?? TRADE_TABLES['wanderer-provisions'],
      dt,
      wanderer.state.haggle
    );
    const player = this.relationToPlayer(wanderer);
    if (player.distance > DEFINITION.despawnDistance) {
      runtime.remove(wanderer.id);
      return;
    }

    const movement = this.chooseMovement(wanderer, player);
    this.applyMovement(wanderer, movement, dt);
    this.updateAnimation(wanderer, player);
  }

  public interact(
    wanderer: WandererEntity,
    _held: ItemStack | null,
    _creativeMode: boolean,
    _runtime: MobRuntime,
    _sneaking?: boolean
  ): MobInteractionResult | null {
    const tableId = TRADE_TABLES[wanderer.state.tradeTable]
      ? wanderer.state.tradeTable
      : 'wanderer-provisions';
    const stock = wanderer.state.stock;
    const haggle = wanderer.state.haggle;
    const table = TRADE_TABLES[tableId];
    this.onOpenTrade({
      tableId,
      stockAt: (index) => stock.stocks[index] ?? 0,
      recordSale: (index) => recordSale(stock, table, index),
      giveCountAt: (index) => {
        const offer = table.offers[index];
        return offer ? haggleGiveCount(offer, haggle.discount) : 0;
      },
      haggleAttempts: () => haggle.attemptsLeft,
      discountLevel: () => haggle.discount,
      haggle: () => applyHaggle(haggle, stock),
    });
    return { swing: true };
  }

  // ---- Spawning ---------------------------------------------------------------

  private trySpawn(runtime: MobRuntime): void {
    if (runtime.countSpecies(this.species) >= DEFINITION.maxPopulation) return;
    if (runtime.hasSpeciesWithinHorizontal(this.species, this.player.position, MINIMUM_SPAWN_SPACING)) {
      return;
    }

    const site = findNearestRuinSite(
      this.getStructurePlacer(),
      this.player.position.x,
      this.player.position.z,
      SITE_SEARCH_DISTANCE
    );
    if (!site) return;

    const surfaceY = this.world.terrainGen.getSurfaceHeight(site.x, site.z);
    const center = new THREE.Vector3(site.x, surfaceY, site.z);
    const position = findGroundMobSpawn(this.world, center, {
      attempts: SPAWN_ATTEMPTS,
      minimumRadius: SPAWN_MINIMUM_RADIUS,
      radiusVariance: SPAWN_RADIUS_VARIANCE,
      scanAbove: SPAWN_SCAN_ABOVE,
      scanBelow: SPAWN_SCAN_BELOW,
      acceptsColumn: (x, z) => {
        const awayX = x - this.player.position.x;
        const awayZ = z - this.player.position.z;
        return Math.hypot(awayX, awayZ) <= DEFINITION.despawnDistance - 20;
      },
    });
    if (!position) return;
    if (runtime.hasSpeciesWithinHorizontal(this.species, position, MINIMUM_SPAWN_SPACING)) {
      return;
    }
    this.spawnWanderer(position, runtime);
  }

  private spawnWanderer(position: THREE.Vector3, runtime: MobRuntime): void {
    const visual = createWandererVisual();
    visual.root.position.copy(position);
    this.scene.add(visual.root);

    const tradeTable = pickTradeTable();
    runtime.spawn(this, {
      position,
      age: Math.random() * 8,
      state: {
        activity: 'idle',
        activityTimer: 1 + Math.random() * 2.5,
        facingAngle: Math.random() * Math.PI * 2,
        tradeTable,
        stock: createStockState(TRADE_TABLES[tradeTable]),
        haggle: createHaggleState(),
      },
      visual,
    });
  }

  // ---- Behavior ---------------------------------------------------------------

  private relationToPlayer(wanderer: WandererEntity): PlayerRelation {
    const awayX = wanderer.position.x - this.player.position.x;
    const awayZ = wanderer.position.z - this.player.position.z;
    return { awayX, awayZ, distance: Math.hypot(awayX, awayZ) };
  }

  private chooseMovement(wanderer: WandererEntity, player: PlayerRelation): MovementIntent {
    if (wanderer.state.activity === 'fleeing-player') {
      if (wanderer.state.activityTimer > 0) {
        const inverseDistance = 1 / Math.max(0.001, player.distance);
        return {
          directionX: player.awayX * inverseDistance,
          directionZ: player.awayZ * inverseDistance,
          speed: FLEE_SPEED,
        };
      }
      wanderer.state.activity = 'idle';
      wanderer.state.activityTimer = 1 + Math.random() * 2;
    }

    if (wanderer.state.activityTimer <= 0) this.chooseNewActivity(wanderer);

    if (wanderer.state.activity === 'wandering' && wanderer.state.activityTimer > 0.6) {
      return {
        directionX: Math.sin(wanderer.state.facingAngle),
        directionZ: Math.cos(wanderer.state.facingAngle),
        speed: WANDER_SPEED,
      };
    }

    wanderer.state.activity = 'idle';
    return NO_MOVEMENT;
  }

  private chooseNewActivity(wanderer: WandererEntity): void {
    wanderer.state.facingAngle = Math.random() * Math.PI * 2;
    if (Math.random() < 0.65) {
      wanderer.state.activity = 'wandering';
      wanderer.state.activityTimer = 1.6 + Math.random() * 3.4;
    } else {
      wanderer.state.activity = 'idle';
      wanderer.state.activityTimer = 1.4 + Math.random() * 3;
    }
  }

  // ---- Movement and animation -------------------------------------------------

  private applyMovement(
    wanderer: WandererEntity,
    intent: MovementIntent,
    dt: number
  ): void {
    const result = moveGroundMob(wanderer, intent, BODY_SHAPE, this.world, dt, {
      response: MOVEMENT_RESPONSE,
    });
    if (!result.collidedHorizontally) return;

    wanderer.velocity.x *= -0.2;
    wanderer.velocity.z *= -0.2;
    wanderer.state.facingAngle += Math.PI * (0.5 + Math.random());
    wanderer.state.activity = 'idle';
    wanderer.state.activityTimer = 0.8;
  }

  private updateAnimation(wanderer: WandererEntity, player: PlayerRelation): void {
    const speed = Math.hypot(wanderer.velocity.x, wanderer.velocity.z);
    const facing = speed > 0.08
      ? wanderer.state.facingAngle
      : player.distance <= FACE_PLAYER_DISTANCE
        ? Math.atan2(-player.awayX, -player.awayZ)
        : wanderer.state.facingAngle;
    updateWandererVisual(wanderer.visual, {
      age: wanderer.age,
      hurt: wanderer.hurtTimer > 0,
      position: wanderer.position,
      velocity: wanderer.velocity,
      facing,
    });
  }

  // ---- Persistence ------------------------------------------------------------

  public saveState(wanderer: WandererEntity): unknown {
    return { ...wanderer.state };
  }

  public restore(snapshot: SavedMobSnapshot, runtime: MobRuntime): void {
    const saved = snapshot.state && typeof snapshot.state === 'object'
      ? snapshot.state as Record<string, unknown>
      : {};
    const position = new THREE.Vector3(...snapshot.position);
    const visual = createWandererVisual();
    visual.root.position.copy(position);
    this.scene.add(visual.root);

    const tradeTable = typeof saved.tradeTable === 'string' && isTradeTableId(saved.tradeTable)
      ? saved.tradeTable
      : pickTradeTable();

    runtime.spawn(this, {
      id: snapshot.id,
      position,
      velocity: new THREE.Vector3(...snapshot.velocity),
      health: snapshot.health,
      age: snapshot.age,
      hurtTimer: snapshot.hurtTimer,
      state: {
        activity: saved.activity === 'wandering' || saved.activity === 'fleeing-player'
          ? saved.activity
          : 'idle',
        activityTimer: Number(saved.activityTimer) || 0,
        facingAngle: Number(saved.facingAngle) || 0,
        tradeTable,
        stock: sanitizeStockState(saved.stock, TRADE_TABLES[tradeTable]),
        haggle: sanitizeHaggleState(saved.haggle),
      },
      visual,
    });
  }

  // ---- Combat and removal -----------------------------------------------------

  public onDamaged(
    wanderer: WandererEntity,
    direction: THREE.Vector3,
    _runtime: MobRuntime
  ): void {
    wanderer.velocity.x += direction.x * 3.6;
    wanderer.velocity.y = 3.1;
    wanderer.velocity.z += direction.z * 3.6;
    wanderer.state.activity = 'fleeing-player';
    wanderer.state.activityTimer = FLEE_SECONDS_MIN + Math.random() * FLEE_SECONDS_VARIANCE;
    this.audio.playWandererHit();
  }

  public onDeath(wanderer: WandererEntity, _runtime: MobRuntime): void {
    this.audio.playWandererDeath();
    this.particles.spawnBurst(
      wanderer.position.x - 0.5,
      wanderer.position.y,
      wanderer.position.z - 0.5,
      BlockId.Grass
    );
    for (const stack of rollMobLoot(DEFINITION.lootTable)) {
      this.drops.spawnDrop(
        wanderer.position.x,
        wanderer.position.y + 0.25,
        wanderer.position.z,
        stack
      );
    }
  }

  public dispose(wanderer: WandererEntity): void {
    this.scene.remove(wanderer.visual.root);
    disposeWandererVisual(wanderer.visual);
  }
}
