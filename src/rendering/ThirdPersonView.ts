import * as THREE from 'three';
import { isBlockSolid } from '../content/BlockQueries';
import type { Player } from '../player/Player';
import type { World } from '../world/World';

/** Simple local avatar and collision-aware camera; gameplay targeting still starts at the eye. */
export class ThirdPersonView {
  private readonly root = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private readonly resources: Array<THREE.BufferGeometry | THREE.Material> = [];
  private phase = 0;
  constructor(private readonly scene: THREE.Scene, private readonly player: Player, private readonly world: Pick<World, 'getBlock'>) {
    const makePart = (size: [number, number, number], color: number, x: number, y: number, z: number): THREE.Mesh => {
      const geometry = new THREE.BoxGeometry(...size);
      const material = new THREE.MeshBasicMaterial({ color });
      this.resources.push(geometry, material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      this.root.add(mesh);
      return mesh;
    };
    makePart([0.48, 0.48, 0.48], 0xd8ae8a, 0, 1.52, 0);
    makePart([0.54, 0.62, 0.3], 0x4f7481, 0, 0.98, 0);
    makePart([0.16, 0.58, 0.18], 0x4f7481, -0.36, 0.98, 0);
    makePart([0.16, 0.58, 0.18], 0x4f7481, 0.36, 0.98, 0);
    this.legs.push(makePart([0.2, 0.65, 0.22], 0x3c4655, -0.14, 0.33, 0));
    this.legs.push(makePart([0.2, 0.65, 0.22], 0x3c4655, 0.14, 0.33, 0));
    scene.add(this.root);
  }

  update(dt: number): void {
    const eye = this.player.getEyePosition();
    const direction = this.player.getForwardDirection().negate();
    let distance = 0;
    // Keep the camera and near plane out of solid voxels, including tight caves.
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
    this.root.rotation.y = this.player.yaw;
    this.root.scale.y = this.player.crouching ? 0.83 : 1;
    this.root.visible = distance > 0.8;
    const speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    this.phase += dt * Math.min(10, speed * 2);
    const stride = this.player.onGround ? Math.sin(this.phase) * Math.min(0.45, speed * 0.1) : 0;
    this.legs[0].rotation.x = stride;
    this.legs[1].rotation.x = -stride;
  }

  dispose(): void {
    this.scene.remove(this.root);
    for (const resource of this.resources) resource.dispose();
    this.player.syncCamera();
  }
}
