import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { BlockId } from '../content/BlockId';
import { rollMobLoot } from '../content/loot/MobLoot';
import { MOB_DEFINITIONS, VAULT_SENTINEL_ID } from '../content/mobs/MobDefinitions';
import { Player } from '../player/Player';
import { raycastVoxel } from '../player/Raycaster';
import { PlayerVitals } from '../player/PlayerVitals';
import { BreakParticles } from '../rendering/BreakParticles';
import { DroppedItemManager } from '../rendering/DroppedItems';
import type { StructurePlacer } from '../Structures/StructurePlacer';
import { World } from '../world/World';
import { findNearestVaultSite } from './VaultSites';
import {
  createVaultSentinelVisual,
  disposeVaultSentinelVisual,
  updateVaultSentinelVisual,
  type SentinelVariantId,
  VaultSentinelVisual,
} from './VaultSentinelVisual';
import {
  findGroundMobSpawn,
  MovementIntent,
  moveGroundMob,
} from '../entities/MobMechanics';
import {
  MobEntity,
  MobRuntime,
  MobSpeciesBehavior,
  MobTag,
  SavedMobSnapshot,
} from '../entities/MobTypes';

type SentinelActivity = 'idle' | 'wandering' | 'pursuing-player';

interface SentinelState {
  activity: SentinelActivity;
  facingAngle: number;
  decisionTimer: number;
  attackTimer: number;
  roarTimer: number;
  /** Which archetype spawned; legacy saves without the field read as 'sentinel'. */
  variant: SentinelVariantId;
}

/** Per-archetype combat profile: the tank sentinel vs the fast skirmisher. */
export interface SentinelVariantSpec {
  readonly maxHealth: number;
  readonly attackDamage: number;
  readonly attackCooldownSeconds: number;
  readonly attackDistance: number;
  readonly wanderSpeed: number;
  readonly pursuitSpeed: number;
  readonly closePursuitSpeed: number;
}

export const SENTINEL_VARIANTS: Readonly<Record<SentinelVariantId, SentinelVariantSpec>> = {
  sentinel: {
    maxHealth: 40,
    attackDamage: 6,
    attackCooldownSeconds: 1.4,
    attackDistance: 1.6,
    wanderSpeed: 0.55,
    pursuitSpeed: 1.9,
    closePursuitSpeed: 1.35,
  },
  skirmisher: {
    maxHealth: 24,
    attackDamage: 3,
    attackCooldownSeconds: 0.8,
    attackDistance: 1.4,
    wanderSpeed: 0.8,
    pursuitSpeed: 2.7,
    closePursuitSpeed: 2.05,
  },
};

export function sanitizeSentinelVariant(value: unknown): SentinelVariantId {
  return value === 'skirmisher' ? 'skirmisher' : 'sentinel';
}

/** What a vault holds: the boss archetype plus 0–2 skirmisher guards. */
export interface VaultGarrison {
  readonly boss: SentinelVariantId;
  readonly guards: number;
}

/** Seedless roll for a vault encounter: 65% tank boss; guards 0/1/2 at 45/35/20%. */
export function rollGarrison(random: () => number = Math.random): VaultGarrison {
  const boss = random() < 0.65 ? 'sentinel' : 'skirmisher';
  const guardRoll = random();
  const guards = guardRoll < 0.45 ? 0 : guardRoll < 0.8 ? 1 : 2;
  return { boss, guards };
}

type SentinelEntity = MobEntity<SentinelState, VaultSentinelVisual>;

interface PlayerRelation {
  towardX: number;
  towardZ: number;
  horizontalDistance: number;
  verticalDistance: number;
}

const DEFINITION = MOB_DEFINITIONS[VAULT_SENTINEL_ID];

const INITIAL_SPAWN_DELAY = 6;
const VAULT_SEARCH_DISTANCE = 40;
const SPAWN_ATTEMPTS = 12;
const SPAWN_RADIUS_VARIANCE = 2.2;
const SPAWN_SCAN_ABOVE = 2;
const SPAWN_INTERIOR_HALF_SPAN = 2;
const MINIMUM_SPAWN_SPACING = 4;
const PLAYER_SIGHT_DISTANCE = 10;
const ROAR_DISTANCE = 8;
const ATTACK_MAXIMUM_HEIGHT_DIFFERENCE = 1.8;
const ATTACK_KNOCKBACK = 5.4;
const ATTACK_UPWARD_KNOCKBACK = 3.6;
const CLOSE_PURSUIT_DISTANCE = 2.4;
const GUARD_MINIMUM_RADIUS = 1.2;
const GUARD_SPAWN_ATTEMPTS = 8;
const MOVEMENT_RESPONSE = 4.6;
const LINE_OF_SIGHT_TOLERANCE = 0.35;
const HURT_INVULNERABILITY_SECONDS = 0.35;

const BODY_SHAPE = { radius: DEFINITION.radius, height: DEFINITION.height };

/**
 * Boss encounter: a rare Vault Sentinel that waits inside buried vaults.
 * Spawning requires a vault site within reach (structure dependency) and only
 * places the mob inside the sealed room; it pursues and attacks like the other
 * hostiles once the player breaks in.
 *
 * Frame order: spawn scheduling → despawn check → timers → sensing → behavior
 * → attacks → movement → animation.
 */
export class VaultSentinelSpecies
  implements MobSpeciesBehavior<SentinelState, VaultSentinelVisual>
{
  public readonly species = VAULT_SENTINEL_ID;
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
    private readonly vitals: PlayerVitals,
    private readonly drops: DroppedItemManager,
    private readonly particles: BreakParticles,
    private readonly audio: AudioManager,
    private readonly getStructurePlacer: () => StructurePlacer | null
  ) {}

  // ---- Public species contract ------------------------------------------------

  public updateSpawning(dt: number, runtime: MobRuntime): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    this.spawnTimer = DEFINITION.spawnDelay.minimum
      + Math.random() * DEFINITION.spawnDelay.variance;
    this.trySpawn(runtime);
  }

  public update(sentinel: SentinelEntity, dt: number, runtime: MobRuntime): void {
    sentinel.state.attackTimer = Math.max(0, sentinel.state.attackTimer - dt);
    sentinel.state.decisionTimer -= dt;
    sentinel.state.roarTimer = Math.max(0, sentinel.state.roarTimer - dt);

    const player = this.relationToPlayer(sentinel);
    if (player.horizontalDistance > DEFINITION.despawnDistance) {
      runtime.remove(sentinel.id);
      return;
    }

    const movement = this.chooseMovement(sentinel, player);
    this.applyMovement(sentinel, movement, dt);
    this.updateAnimation(sentinel);
  }

  // ---- Spawning ---------------------------------------------------------------

  private trySpawn(runtime: MobRuntime): void {
    if (runtime.countSpecies(this.species) >= DEFINITION.maxPopulation) return;
    if (runtime.hasSpeciesWithinHorizontal(
      this.species, this.player.position, MINIMUM_SPAWN_SPACING
    )) return;

    const site = findNearestVaultSite(
      this.getStructurePlacer(),
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      VAULT_SEARCH_DISTANCE
    );
    if (!site) return;

    const center = new THREE.Vector3(site.x, site.y, site.z);
    const position = findGroundMobSpawn(this.world, center, {
      attempts: SPAWN_ATTEMPTS,
      minimumRadius: 0,
      radiusVariance: SPAWN_RADIUS_VARIANCE,
      scanAbove: SPAWN_SCAN_ABOVE,
      scanBelow: 0,
      // Keep the spawn inside the 7x7 room interior (center ± 2).
      acceptsColumn: (x, z) =>
        Math.abs(x - site.x) <= SPAWN_INTERIOR_HALF_SPAN
        && Math.abs(z - site.z) <= SPAWN_INTERIOR_HALF_SPAN,
    });
    if (!position) return;

    const garrison = rollGarrison();
    this.spawnSentinel(position, runtime, garrison.boss);
    for (let i = 0; i < garrison.guards; i++) {
      const guardPosition = findGroundMobSpawn(this.world, position, {
        attempts: GUARD_SPAWN_ATTEMPTS,
        minimumRadius: GUARD_MINIMUM_RADIUS,
        radiusVariance: SPAWN_RADIUS_VARIANCE,
        scanAbove: SPAWN_SCAN_ABOVE,
        scanBelow: 0,
        acceptsColumn: (x, z) =>
          Math.abs(x - site.x) <= SPAWN_INTERIOR_HALF_SPAN
          && Math.abs(z - site.z) <= SPAWN_INTERIOR_HALF_SPAN,
      });
      if (guardPosition) this.spawnSentinel(guardPosition, runtime, 'skirmisher');
    }
  }

  private spawnSentinel(
    position: THREE.Vector3,
    runtime: MobRuntime,
    variant: SentinelVariantId
  ): void {
    const spec = SENTINEL_VARIANTS[variant];
    const visual = createVaultSentinelVisual(variant);
    visual.root.position.copy(position);
    this.scene.add(visual.root);

    runtime.spawn(this, {
      position,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      age: Math.random() * 8,
      state: {
        activity: 'idle',
        facingAngle: Math.random() * Math.PI * 2,
        decisionTimer: 1 + Math.random() * 2,
        attackTimer: 0,
        roarTimer: 0,
        variant,
      },
      visual,
    });
  }

  // ---- Behavior and attacks ---------------------------------------------------

  private relationToPlayer(sentinel: SentinelEntity): PlayerRelation {
    const towardX = this.player.position.x - sentinel.position.x;
    const towardZ = this.player.position.z - sentinel.position.z;
    return {
      towardX,
      towardZ,
      horizontalDistance: Math.hypot(towardX, towardZ),
      verticalDistance: Math.abs(this.player.position.y - sentinel.position.y),
    };
  }

  private chooseMovement(sentinel: SentinelEntity, player: PlayerRelation): MovementIntent {
    if (this.canPursuePlayer(sentinel, player)) {
      return this.pursuePlayer(sentinel, player);
    }
    return this.wander(sentinel);
  }

  private canPursuePlayer(sentinel: SentinelEntity, player: PlayerRelation): boolean {
    return player.horizontalDistance < PLAYER_SIGHT_DISTANCE
      && this.hasLineOfSight(sentinel, player.horizontalDistance)
      && !this.vitals.dead;
  }

  private pursuePlayer(sentinel: SentinelEntity, player: PlayerRelation): MovementIntent {
    const inverseDistance = 1 / Math.max(0.001, player.horizontalDistance);
    const directionX = player.towardX * inverseDistance;
    const directionZ = player.towardZ * inverseDistance;

    sentinel.state.activity = 'pursuing-player';
    sentinel.state.facingAngle = Math.atan2(directionX, directionZ);
    this.tryRoar(sentinel, player.horizontalDistance);
    this.tryAttackPlayer(sentinel, player, directionX, directionZ);

    const spec = SENTINEL_VARIANTS[sentinel.state.variant];
    return {
      directionX,
      directionZ,
      speed: player.horizontalDistance < CLOSE_PURSUIT_DISTANCE
        ? spec.closePursuitSpeed
        : spec.pursuitSpeed,
    };
  }

  private wander(sentinel: SentinelEntity): MovementIntent {
    sentinel.state.activity = 'wandering';
    if (sentinel.state.decisionTimer <= 0) {
      sentinel.state.facingAngle += (Math.random() - 0.5) * Math.PI * 1.6;
      sentinel.state.decisionTimer = 1.4 + Math.random() * 3.2;
    }
    return {
      directionX: Math.sin(sentinel.state.facingAngle),
      directionZ: Math.cos(sentinel.state.facingAngle),
      speed: SENTINEL_VARIANTS[sentinel.state.variant].wanderSpeed,
    };
  }

  private tryRoar(sentinel: SentinelEntity, playerDistance: number): void {
    if (sentinel.state.roarTimer > 0 || playerDistance >= ROAR_DISTANCE) return;
    sentinel.state.roarTimer = 5 + Math.random() * 6;
    this.audio.playVaultSentinelRoar();
  }

  private tryAttackPlayer(
    sentinel: SentinelEntity,
    player: PlayerRelation,
    directionX: number,
    directionZ: number
  ): void {
    const spec = SENTINEL_VARIANTS[sentinel.state.variant];
    const inMeleeRange = player.horizontalDistance < spec.attackDistance
      && player.verticalDistance < ATTACK_MAXIMUM_HEIGHT_DIFFERENCE;
    if (!inMeleeRange || sentinel.state.attackTimer > 0) return;

    sentinel.state.attackTimer = spec.attackCooldownSeconds;
    const knockback = this.vitals.knockbackMultiplier;
    if (!this.vitals.damage(spec.attackDamage, 'mob')) return;

    this.player.velocity.x += directionX * ATTACK_KNOCKBACK * knockback;
    this.player.velocity.y = Math.max(
      this.player.velocity.y,
      ATTACK_UPWARD_KNOCKBACK * knockback
    );
    this.player.velocity.z += directionZ * ATTACK_KNOCKBACK * knockback;
  }

  private hasLineOfSight(sentinel: SentinelEntity, distance: number): boolean {
    const origin = new THREE.Vector3(
      sentinel.position.x,
      sentinel.position.y + 1.1,
      sentinel.position.z
    );
    const direction = this.player.getEyePosition().sub(origin).normalize();
    const hit = raycastVoxel(this.world, origin, direction, distance);
    return !hit || hit.distance >= distance - LINE_OF_SIGHT_TOLERANCE;
  }

  // ---- Movement and animation -------------------------------------------------

  private applyMovement(
    sentinel: SentinelEntity,
    intent: MovementIntent,
    dt: number
  ): void {
    const result = moveGroundMob(sentinel, intent, BODY_SHAPE, this.world, dt, {
      response: MOVEMENT_RESPONSE,
    });
    if (!result.collidedHorizontally) return;

    sentinel.velocity.x *= -0.2;
    sentinel.velocity.z *= -0.2;
    sentinel.state.facingAngle += Math.PI * (0.4 + Math.random() * 0.8);
    sentinel.state.activity = 'idle';
    sentinel.state.decisionTimer = 0.7;
  }

  private updateAnimation(sentinel: SentinelEntity): void {
    updateVaultSentinelVisual(sentinel.visual, {
      age: sentinel.age,
      hurt: sentinel.hurtTimer > 0,
      position: sentinel.position,
      velocity: sentinel.velocity,
      facing: sentinel.state.facingAngle,
    });
  }

  // ---- Persistence ------------------------------------------------------------

  public saveState(sentinel: SentinelEntity): unknown {
    return { ...sentinel.state };
  }

  public restore(snapshot: SavedMobSnapshot, runtime: MobRuntime): void {
    const saved = snapshot.state && typeof snapshot.state === 'object'
      ? snapshot.state as Record<string, unknown>
      : {};
    const position = new THREE.Vector3(...snapshot.position);
    const variant = sanitizeSentinelVariant(saved.variant);
    const spec = SENTINEL_VARIANTS[variant];
    const visual = createVaultSentinelVisual(variant);
    visual.root.position.copy(position);
    this.scene.add(visual.root);

    runtime.spawn(this, {
      id: snapshot.id,
      position,
      velocity: new THREE.Vector3(...snapshot.velocity),
      health: Math.min(snapshot.health, spec.maxHealth),
      maxHealth: spec.maxHealth,
      age: snapshot.age,
      hurtTimer: snapshot.hurtTimer,
      state: {
        activity: saved.activity === 'pursuing-player' || saved.activity === 'wandering'
          ? saved.activity
          : 'idle',
        facingAngle: Number(saved.facingAngle) || 0,
        decisionTimer: Number(saved.decisionTimer) || 0,
        attackTimer: Number(saved.attackTimer) || 0,
        roarTimer: Number(saved.roarTimer) || 0,
        variant,
      },
      visual,
    });
  }

  // ---- Combat and removal -----------------------------------------------------

  public onDamaged(
    sentinel: SentinelEntity,
    direction: THREE.Vector3,
    _runtime: MobRuntime
  ): void {
    sentinel.velocity.x += direction.x * 4.4;
    sentinel.velocity.y = 3.4;
    sentinel.velocity.z += direction.z * 4.4;
    sentinel.state.activity = 'pursuing-player';
    sentinel.state.decisionTimer = 1;
    this.audio.playVaultSentinelHit();
  }

  public onDeath(sentinel: SentinelEntity, _runtime: MobRuntime): void {
    this.audio.playVaultSentinelDeath();
    // Stone-colored burst; the sentinel is a construct of the vault itself.
    this.particles.spawnBurst(
      sentinel.position.x - 0.5,
      sentinel.position.y + 0.5,
      sentinel.position.z - 0.5,
      BlockId.Stone
    );
    for (const stack of rollMobLoot(DEFINITION.lootTable)) {
      this.drops.spawnDrop(
        sentinel.position.x,
        sentinel.position.y + 0.3,
        sentinel.position.z,
        stack
      );
    }
  }

  public dispose(sentinel: SentinelEntity): void {
    this.scene.remove(sentinel.visual.root);
    disposeVaultSentinelVisual(sentinel.visual);
  }
}
