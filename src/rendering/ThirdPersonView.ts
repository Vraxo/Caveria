import * as THREE from 'three';
import { BlockId } from '../content/BlockId';
import { isBlockSolid } from '../content/BlockQueries';
import { ITEMS, ItemId, type ItemStack } from '../items/Item';
import type { ArmorSnapshot } from '../player/ArmorManager';
import type { Player } from '../player/Player';
import type { World } from '../world/World';
import type { TextureAtlas } from './TextureAtlas';

// Classic block-avatar proportions: head 8x8x8, torso 8x12x4, limbs 4x12x4.
// Scaled to Caveria's 1.8-block standing collider, not copied texture assets.
const PIXEL = 1.8 / 32;
const HEAD = 8 * PIXEL;
const LIMB = 4 * PIXEL;
const BODY_HEIGHT = 12 * PIXEL;
const SHOULDER_Y = BODY_HEIGHT * 2;
const ARM_X = 6 * PIXEL;
const LEG_X = 2 * PIXEL;

export interface ThirdPersonPose {
  swing?: number;
  place?: number;
  bowDraw?: number;
  mounted?: boolean;
  equipped?: ItemStack | null;
  armor?: ArmorSnapshot;
}

/** Minecraft-proportioned local avatar and collision-aware rear camera. */
export class ThirdPersonView {
  private readonly root = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly arms = [new THREE.Group(), new THREE.Group()];
  private readonly legs = [new THREE.Group(), new THREE.Group()];
  private readonly handItem = new THREE.Group();
  private readonly armorMeshes: Record<keyof ArmorSnapshot, THREE.Mesh[]> = { helmet: [], chestplate: [], leggings: [], boots: [] };
  private readonly resources: Array<THREE.BufferGeometry | THREE.Material> = [];
  private itemTexture: THREE.CanvasTexture | null = null;
  private itemGeometry: THREE.BufferGeometry | null = null;
  private itemMaterial: THREE.Material | null = null;
  private itemId: ItemId | null = null;
  private phase = 0;
  private bodyYaw: number;

  /** The avatar can participate in optional shadow rendering. */
  public get shadowRoot(): THREE.Object3D { return this.root; }

  constructor(
    private readonly scene: THREE.Scene,
    private readonly player: Player,
    private readonly world: Pick<World, 'getBlock'>,
    private readonly atlas?: TextureAtlas,
  ) {
    this.bodyYaw = player.yaw;
    this.root.name = 'player-avatar';
    this.head.name = 'player-head';
    this.body.name = 'player-body';
    this.arms[0].name = 'player-right-arm'; this.arms[1].name = 'player-left-arm';
    this.legs[0].name = 'player-right-leg'; this.legs[1].name = 'player-left-leg';
    this.root.add(this.body, this.head, ...this.arms, ...this.legs);
    this.head.position.y = SHOULDER_Y;
    this.body.position.y = SHOULDER_Y;
    this.arms[0].position.set(ARM_X, SHOULDER_Y, 0);
    this.arms[1].position.set(-ARM_X, SHOULDER_Y, 0);
    this.legs[0].position.set(LEG_X, BODY_HEIGHT, 0);
    this.legs[1].position.set(-LEG_X, BODY_HEIGHT, 0);

    this.box(this.head, [HEAD, HEAD, HEAD], 0xd1a582, 0, HEAD / 2, 0);
    // Original minimal face and hair, kept separate so head rotation is obvious.
    this.box(this.head, [HEAD * 1.01, 2 * PIXEL, HEAD * 1.01], 0x45362d, 0, HEAD - PIXEL, 0);
    this.box(this.head, [PIXEL, PIXEL, 0.003], 0x272d35, -2 * PIXEL, 4 * PIXEL, -HEAD / 2 - 0.002);
    this.box(this.head, [PIXEL, PIXEL, 0.003], 0x272d35, 2 * PIXEL, 4 * PIXEL, -HEAD / 2 - 0.002);
    this.box(this.body, [HEAD, BODY_HEIGHT, LIMB], 0x537787, 0, -BODY_HEIGHT / 2, 0);
    for (const arm of this.arms) {
      this.box(arm, [LIMB, BODY_HEIGHT, LIMB], 0x537787, 0, -BODY_HEIGHT / 2, 0);
      this.box(arm, [LIMB * 1.005, 4 * PIXEL, LIMB * 1.005], 0xd1a582, 0, -BODY_HEIGHT + 2 * PIXEL, 0);
    }
    for (const leg of this.legs) this.box(leg, [LIMB, BODY_HEIGHT, LIMB], 0x405268, 0, -BODY_HEIGHT / 2, 0);
    this.arms[0].add(this.handItem);
    this.handItem.position.set(0, -BODY_HEIGHT + 0.05, -0.12);
    this.addArmor();
    scene.add(this.root);
  }

  private box(parent: THREE.Object3D, size: [number, number, number], color: number, x: number, y: number, z: number): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(...size);
    const material = new THREE.MeshBasicMaterial({ color });
    this.resources.push(geometry, material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private addArmor(): void {
    const add = (slot: keyof ArmorSnapshot, parent: THREE.Object3D, size: [number, number, number], y: number) => {
      const mesh = this.box(parent, size, 0xffffff, 0, y, 0);
      mesh.visible = false;
      this.armorMeshes[slot].push(mesh);
    };
    add('helmet', this.head, [HEAD + 0.025, HEAD + 0.025, HEAD + 0.025], HEAD / 2);
    add('chestplate', this.body, [HEAD + 0.025, BODY_HEIGHT + 0.025, LIMB + 0.025], -BODY_HEIGHT / 2);
    for (const arm of this.arms) add('chestplate', arm, [LIMB + 0.025, 7 * PIXEL, LIMB + 0.025], -3.5 * PIXEL);
    for (const leg of this.legs) {
      add('leggings', leg, [LIMB + 0.02, 8 * PIXEL, LIMB + 0.02], -4 * PIXEL);
      add('boots', leg, [LIMB + 0.03, 4 * PIXEL, LIMB + 0.03], -BODY_HEIGHT + 2 * PIXEL);
    }
  }

  private updateArmor(armor?: ArmorSnapshot): void {
    for (const slot of ['helmet', 'chestplate', 'leggings', 'boots'] as const) {
      const item = armor?.[slot];
      const color = item && item.id >= ItemId.GoldHelmet && item.id <= ItemId.GoldBoots ? 0xe5b83a : 0x77515d;
      for (const mesh of this.armorMeshes[slot]) {
        mesh.visible = !!item;
        (mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      }
    }
  }

  private clearItem(): void {
    this.handItem.clear();
    this.itemGeometry?.dispose(); this.itemMaterial?.dispose(); this.itemTexture?.dispose();
    this.itemGeometry = null; this.itemMaterial = null; this.itemTexture = null;
  }

  /** Invalidate after a texture pack change so the icon is rebuilt. */
  public refreshItem(): void { this.itemId = null; this.clearItem(); }

  private setItem(stack?: ItemStack | null): void {
    const id = stack?.id ?? null;
    if (id === this.itemId) return;
    this.clearItem();
    this.itemId = id;
    if (id === null || !this.atlas) return;
    const definition = ITEMS[id];
    if (!definition) return;
    const canvas = definition.placeBlockId !== null
      ? this.atlas.createBlockIcon(definition.placeBlockId)
      : this.atlas.getOrCreateItemSprite16(id);
    this.itemTexture = new THREE.CanvasTexture(canvas);
    this.itemTexture.colorSpace = THREE.SRGBColorSpace;
    this.itemTexture.magFilter = THREE.NearestFilter;
    this.itemTexture.minFilter = THREE.NearestFilter;
    this.itemGeometry = new THREE.PlaneGeometry(0.34, 0.34);
    this.itemMaterial = new THREE.MeshBasicMaterial({ map: this.itemTexture, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
    const sprite = new THREE.Mesh(this.itemGeometry, this.itemMaterial);
    sprite.rotation.y = -0.4;
    sprite.position.set(0, -0.09, -0.08);
    this.handItem.add(sprite);
  }

  update(dt: number, pose: ThirdPersonPose = {}): void {
    const eye = this.player.getEyePosition();
    const direction = this.player.getForwardDirection().negate();
    let distance = 0;
    for (let d = 0.2; d <= 4; d += 0.1) {
      const p = eye.clone().addScaledVector(direction, d);
      let blocked = false;
      for (const dx of [-0.15, 0.15]) for (const dy of [-0.15, 0.15]) for (const dz of [-0.15, 0.15]) {
        if (isBlockSolid(this.world.getBlock(p.x + dx, p.y + dy, p.z + dz))) blocked = true;
      }
      if (blocked) break;
      distance = d;
    }
    this.player.camera.position.copy(eye).addScaledVector(direction, Math.max(0, distance - 0.1));
    this.root.position.copy(this.player.position);
    this.root.visible = distance > 0.8;

    const speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    const moving = speed > 0.12 && this.player.onGround && !pose.mounted;
    const targetYaw = this.player.yaw;
    const yawDelta = THREE.MathUtils.euclideanModulo(targetYaw - this.bodyYaw + Math.PI, Math.PI * 2) - Math.PI;
    this.bodyYaw += yawDelta * (1 - Math.exp(-8 * Math.max(0, dt)));
    let headYaw = THREE.MathUtils.euclideanModulo(this.player.yaw - this.bodyYaw + Math.PI, Math.PI * 2) - Math.PI;
    const limit = Math.PI * 0.42;
    if (Math.abs(headYaw) > limit) {
      this.bodyYaw += headYaw - THREE.MathUtils.clamp(headYaw, -limit, limit);
      headYaw = THREE.MathUtils.clamp(headYaw, -limit, limit);
    }
    this.root.rotation.y = this.bodyYaw;
    this.head.rotation.set(this.player.pitch, headYaw, 0, 'YXZ');

    this.phase += dt * Math.min(11, speed * 2.2);
    const stride = moving ? Math.sin(this.phase) * Math.min(0.7, speed * 0.14) : 0;
    const crouch = this.player.crouching && !pose.mounted;
    this.body.rotation.x = crouch ? 0.42 : 0;
    this.body.position.y = SHOULDER_Y - (crouch ? 0.12 : 0);
    this.head.position.y = SHOULDER_Y - (crouch ? 0.18 : 0);
    for (const arm of this.arms) arm.position.y = SHOULDER_Y - (crouch ? 0.12 : 0);
    this.legs[0].rotation.x = pose.mounted ? -1.15 : !this.player.onGround ? 0.15 : stride;
    this.legs[1].rotation.x = pose.mounted ? -1.15 : !this.player.onGround ? -0.15 : -stride;
    this.legs[0].rotation.z = pose.mounted ? -0.12 : 0;
    this.legs[1].rotation.z = pose.mounted ? 0.12 : 0;
    const swimming = !pose.mounted && this.world.getBlock(eye.x, eye.y - 0.6, eye.z) === BlockId.Water;
    const swim = swimming ? Math.sin(this.phase * 1.2) * 0.45 - 0.55 : 0;
    this.arms[0].rotation.x = -stride + (crouch ? -0.25 : 0) + swim - (pose.swing ?? 0) * 1.6 - (pose.place ?? 0) * 0.7 - (pose.bowDraw ?? 0) * 1.1;
    this.arms[1].rotation.x = stride + (crouch ? -0.25 : 0) - swim - (pose.bowDraw ?? 0) * 0.8;
    this.updateArmor(pose.armor);
    this.setItem(pose.equipped);
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.clearItem();
    for (const resource of this.resources) resource.dispose();
    this.player.syncCamera();
  }
}
