import * as THREE from 'three';
import { BlockId } from '../content/BlockId';
import { ItemId } from '../items/ItemTypes';
import type { Player } from '../player/Player';
import type { World } from '../world/World';
import type { Hotbar } from '../ui/Hotbar';
import type { StructureKind } from '../Structures/StructurePlacer';

/**
 * Heading needle (compass) and surface minimap (map) HUD. Loaded only when the
 * `navigation` mechanic is enabled; Game drives it from the existing update loop.
 * Terrain sampling helpers are pure so they stay unit-testable outside the DOM.
 */

/** Normalize an angle to (−π, π]. */
export function normalizeAngle(angle: number): number {
  const wrapped = ((angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  // Map −π to +π so the branch cut is consistent.
  return wrapped <= -Math.PI ? Math.PI : wrapped;
}

/**
 * Signed bearing from the player's facing direction to a target, in radians
 * within (−π, π]; positive means the target is to the right (clockwise on the
 * needle). Uses the Player yaw convention: forward = (−sin yaw, −cos yaw).
 */
export function relativeBearing(
  playerX: number,
  playerZ: number,
  targetX: number,
  targetZ: number,
  yaw: number
): number {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const targetWorldAngle = Math.atan2(-dx, -dz);
  return normalizeAngle(yaw - targetWorldAngle);
}

/**
 * Where the compass points: the player's waypoint when one is set, otherwise
 * world spawn. The label follows the same choice.
 */
export function compassTarget(
  waypoint: readonly [number, number, number] | null,
  spawn: { x: number; z: number }
): { x: number; z: number; label: string } {
  if (waypoint) return { x: waypoint[0], z: waypoint[2], label: 'Waypoint' };
  return { x: spawn.x, z: spawn.z, label: 'Spawn' };
}

export type Rgb = readonly [number, number, number];

const VOID_COLOR: Rgb = [40, 44, 52];
const WATER_COLOR: Rgb = [58, 110, 168];
const CANOPY_COLOR: Rgb = [74, 118, 62];

const SURFACE_COLORS: Readonly<Partial<Record<BlockId, Rgb>>> = {
  [BlockId.Grass]: [96, 142, 70],
  [BlockId.Dirt]: [128, 96, 64],
  [BlockId.Stone]: [124, 126, 130],
  [BlockId.Cobblestone]: [110, 112, 116],
  [BlockId.Sand]: [216, 200, 152],
  [BlockId.Glass]: [198, 220, 226],
  [BlockId.SnowGrass]: [222, 230, 234],
  [BlockId.SnowBlock]: [234, 240, 244],
  [BlockId.Sandstone]: [206, 186, 138],
  [BlockId.Cactus]: [86, 138, 74],
  [BlockId.SpruceLog]: [96, 72, 48],
  [BlockId.SpruceLeaves]: [58, 92, 70],
  [BlockId.OakLog]: [122, 94, 58],
  [BlockId.OakLeaves]: [86, 132, 64],
  [BlockId.DeepSlate]: [70, 72, 78],
  [BlockId.MossStone]: [92, 114, 74],
  [BlockId.AmethystCrystal]: [166, 116, 226],
  [BlockId.GlowCrystal]: [96, 214, 226],
  [BlockId.Water]: WATER_COLOR,
  [BlockId.CaveVine]: [70, 120, 78],
};

/** Surface color for a single block; unknown or absent blocks read as void. */
export function minimapColorForBlock(blockId: BlockId): Rgb {
  return SURFACE_COLORS[blockId] ?? VOID_COLOR;
}

/**
 * Colors one map column: scans a short band above the terrain surface for
 * canopy or water (so forests and lakes read at a glance), otherwise uses the
 * surface block itself. `blockAt` is the world sampler (Air for unloaded areas).
 */
export function sampleMinimapColumn(
  x: number,
  z: number,
  surfaceY: number,
  blockAt: (x: number, y: number, z: number) => BlockId
): Rgb {
  for (let y = surfaceY + 8; y > surfaceY; y -= 1) {
    const block = blockAt(x, y, z);
    if (block === BlockId.Air) continue;
    if (block === BlockId.Water) return WATER_COLOR;
    if (
      block === BlockId.OakLeaves
      || block === BlockId.SpruceLeaves
      || block === BlockId.OakLog
      || block === BlockId.SpruceLog
    ) {
      return CANOPY_COLOR;
    }
    break;
  }
  return minimapColorForBlock(blockAt(x, surfaceY, z));
}

const CELL_PX = 2;
const GRID_RADIUS = 31;
const GRID_SIZE = GRID_RADIUS * 2 + 1; // 63 columns
const CANVAS_SIZE = GRID_SIZE * CELL_PX; // 126 px
const REFRESH_INTERVAL_SECONDS = 1.5;
const REFRESH_MOVE_BLOCKS = 4;

/**
 * Map-pixel position for a structure icon, or null when the site center falls
 * off the visible grid. Icons are exploration intel rather than player-set
 * markers, so they are not clamped to the edge like the waypoint.
 */
export function structureIconPixel(
  siteX: number,
  siteZ: number,
  originX: number,
  originZ: number
): { x: number; y: number } | null {
  const x = (siteX - originX + GRID_RADIUS + 0.5) * CELL_PX;
  const y = (siteZ - originZ + GRID_RADIUS + 0.5) * CELL_PX;
  if (x < 5 || x > CANVAS_SIZE - 5 || y < 5 || y > CANVAS_SIZE - 5) return null;
  return { x, y };
}

export interface NavigationHudDeps {
  scene: THREE.Scene;
  world: World;
  player: Player;
  hotbar: Hotbar;
  getSpawn: () => { x: number; z: number };
  /** Revealed ruin/vault sites near a point; yields nothing while structures are off. */
  getStructureSites: (
    x: number,
    z: number,
    radius: number
  ) => ReadonlyArray<{ x: number; z: number; kind: StructureKind }>;
  /** Restored per-world waypoint, if any; drives the beacon beam on construction. */
  initialWaypoint?: readonly [number, number, number] | null;
}

export class NavigationHud {
  private readonly needleEl: HTMLElement;
  private readonly compassHudEl: HTMLElement;
  private readonly labelEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private terrainData: ImageData | null = null;
  private structureSites: ReadonlyArray<{ x: number; z: number; kind: StructureKind }> = [];
  private originX = 0;
  private originZ = 0;
  private refreshElapsed = REFRESH_INTERVAL_SECONDS;
  private waypoint: [number, number, number] | null = null;
  private beacon: THREE.Group | null = null;

  public constructor(private readonly deps: NavigationHudDeps) {
    this.compassHudEl = document.getElementById('compass-hud')!;
    this.needleEl = document.getElementById('compass-needle')!;
    this.labelEl = document.getElementById('compass-label')!;
    this.canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    this.context = this.canvas.getContext('2d')!;
    this.context.imageSmoothingEnabled = false;
    if (deps.initialWaypoint) this.setWaypoint(deps.initialWaypoint);
  }

  /** Moves the waypoint (player-placed beacon) and rebuilds the visible beam. */
  public setWaypoint(position: readonly [number, number, number]): void {
    this.waypoint = [position[0], position[1], position[2]];
    this.rebuildBeacon();
  }

  /** Clears the waypoint and its beam (not currently exposed in UI; kept for symmetry). */
  public clearWaypoint(): void {
    this.waypoint = null;
    this.rebuildBeacon();
  }

  /** The waypoint for save snapshots; null when unset. */
  public waypointSnapshot(): [number, number, number] | null {
    return this.waypoint ? [...this.waypoint] : null;
  }

  private rebuildBeacon(): void {
    if (this.beacon) {
      this.deps.scene.remove(this.beacon);
      this.beacon.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          (child.material as THREE.Material).dispose();
        }
      });
      this.beacon = null;
    }
    if (!this.waypoint) return;

    const group = new THREE.Group();
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 40, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc857,
        transparent: true,
        opacity: 0.4,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    column.position.y = 20;
    column.renderOrder = 30;
    const cap = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55),
      new THREE.MeshBasicMaterial({
        color: 0xffd97a,
        depthTest: false,
        depthWrite: false,
        fog: false,
      })
    );
    cap.position.y = 40.4;
    cap.renderOrder = 31;
    group.add(column, cap);
    group.position.set(this.waypoint[0], this.waypoint[1], this.waypoint[2]);
    this.deps.scene.add(group);
    this.beacon = group;
  }

  public update(dt: number): void {
    const heldId = this.deps.hotbar.selectedStack?.id ?? null;
    const showCompass = heldId === ItemId.Compass;
    const showMap = heldId === ItemId.Map;

    this.compassHudEl.classList.toggle('hidden', !showCompass);
    this.canvas.classList.toggle('hidden', !showMap);

    if (showCompass) this.updateNeedle();
    if (showMap) {
      this.refreshTerrain(dt);
      this.drawMinimap();
    } else {
      // Restart the cadence so re-selecting the map refreshes immediately.
      this.refreshElapsed = REFRESH_INTERVAL_SECONDS;
    }
  }

  private updateNeedle(): void {
    const { player } = this.deps;
    const target = compassTarget(this.waypoint, this.deps.getSpawn());
    const bearing = relativeBearing(
      player.position.x,
      player.position.z,
      target.x,
      target.z,
      player.yaw
    );
    this.needleEl.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
    if (this.labelEl.textContent !== target.label) {
      this.labelEl.textContent = target.label;
    }
  }

  private refreshTerrain(dt: number): void {
    const { player, world } = this.deps;
    const px = Math.floor(player.position.x);
    const pz = Math.floor(player.position.z);
    const moved = this.terrainData === null
      || Math.abs(px - this.originX) > REFRESH_MOVE_BLOCKS
      || Math.abs(pz - this.originZ) > REFRESH_MOVE_BLOCKS;
    this.refreshElapsed += dt;
    if (!moved && this.refreshElapsed < REFRESH_INTERVAL_SECONDS) return;

    this.refreshElapsed = 0;
    this.originX = px;
    this.originZ = pz;
    // Sites follow the terrain cadence: revealed only for chunks stamped this session.
    this.structureSites = this.deps.getStructureSites(px, pz, GRID_RADIUS + 4);
    const data = this.context.createImageData(CANVAS_SIZE, CANVAS_SIZE);
    const pixels = data.data;
    const blockAt = (x: number, y: number, z: number) => world.getBlock(x, y, z);
    for (let j = 0; j < GRID_SIZE; j += 1) {
      const wz = this.originZ + j - GRID_RADIUS;
      for (let i = 0; i < GRID_SIZE; i += 1) {
        const wx = this.originX + i - GRID_RADIUS;
        const surfaceY = world.terrainGen.getSurfaceHeight(wx, wz);
        const [r, g, b] = sampleMinimapColumn(wx, wz, surfaceY, blockAt);
        const pixelIndex = ((j * CELL_PX) * CANVAS_SIZE + (i * CELL_PX)) * 4;
        for (let sy = 0; sy < CELL_PX; sy += 1) {
          for (let sx = 0; sx < CELL_PX; sx += 1) {
            const offset = pixelIndex + (sy * CANVAS_SIZE + sx) * 4;
            pixels[offset] = r;
            pixels[offset + 1] = g;
            pixels[offset + 2] = b;
            pixels[offset + 3] = 255;
          }
        }
      }
    }
    this.terrainData = data;
  }

  private drawMinimap(): void {
    if (!this.terrainData) return;
    const { player } = this.deps;
    const context = this.context;
    context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    context.putImageData(this.terrainData, 0, 0);

    const toPixel = (worldX: number, worldZ: number) => ({
      x: (worldX - this.originX + GRID_RADIUS + 0.5) * CELL_PX,
      y: (worldZ - this.originZ + GRID_RADIUS + 0.5) * CELL_PX,
    });

    // Structure icons: revealed ruins (stone squares) and buried vaults (violet dots).
    for (const site of this.structureSites) {
      const icon = structureIconPixel(site.x, site.z, this.originX, this.originZ);
      if (!icon) continue;
      context.strokeStyle = 'rgba(12, 14, 18, 0.9)';
      context.lineWidth = 1;
      if (site.kind === 'ruin') {
        context.fillStyle = '#c3c7cf';
        context.fillRect(icon.x - 3, icon.y - 3, 6, 6);
        context.strokeRect(icon.x - 3, icon.y - 3, 6, 6);
      } else {
        context.fillStyle = '#b45de8';
        context.beginPath();
        context.arc(icon.x, icon.y, 3.4, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }
    }

    // World spawn marker.
    const spawn = this.deps.getSpawn();
    const spawnPx = toPixel(spawn.x, spawn.z);
    if (
      spawnPx.x >= 0 && spawnPx.x <= CANVAS_SIZE
      && spawnPx.y >= 0 && spawnPx.y <= CANVAS_SIZE
    ) {
      context.fillStyle = '#f4f6fa';
      context.beginPath();
      context.arc(spawnPx.x, spawnPx.y, 3, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(12, 14, 18, 0.9)';
      context.lineWidth = 1;
      context.stroke();
    }

    // Waypoint beacon marker (amber diamond), clamped to the edge when off-map.
    if (this.waypoint) {
      const raw = toPixel(this.waypoint[0], this.waypoint[2]);
      const edgeX = Math.max(6, Math.min(CANVAS_SIZE - 6, raw.x));
      const edgeY = Math.max(6, Math.min(CANVAS_SIZE - 6, raw.y));
      const clamped = edgeX !== raw.x || edgeY !== raw.y;
      context.save();
      context.translate(edgeX, edgeY);
      context.rotate(Math.PI / 4);
      context.fillStyle = clamped ? 'rgba(255, 200, 87, 0.55)' : '#ffc857';
      context.strokeStyle = 'rgba(12, 14, 18, 0.9)';
      context.lineWidth = 1;
      context.fillRect(-4, -4, 8, 8);
      context.strokeRect(-4, -4, 8, 8);
      context.restore();
    }

    // Player arrow at the current position, rotated by yaw.
    const playerPx = toPixel(player.position.x, player.position.z);
    context.save();
    context.translate(playerPx.x, playerPx.y);
    context.rotate(-player.yaw);
    context.fillStyle = '#ffd76a';
    context.strokeStyle = 'rgba(12, 14, 18, 0.9)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, -6);
    context.lineTo(4, 5);
    context.lineTo(0, 3);
    context.lineTo(-4, 5);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }
}
