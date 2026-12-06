import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BlockId } from '../../src/content/BlockId';
import { Player } from '../../src/player/Player';
import { ItemId } from '../../src/items/Item';
import { ThirdPersonView } from '../../src/rendering/ThirdPersonView';

describe('ThirdPersonView', () => {
  it('positions behind the player, respects a wall, and restores first person', () => {
    const scene = new THREE.Scene();
    const player = new Player(new THREE.PerspectiveCamera(), new THREE.Vector3(0.5, 10, 0.5));
    let wall = false;
    const world = { getBlock: (_x: number, _y: number, z: number) => wall && z >= 2 ? BlockId.Stone : BlockId.Air };
    const view = new ThirdPersonView(scene, player, world);
    view.update(0.1);
    expect(player.camera.position.z).toBeGreaterThan(4);
    expect(player.getEyePosition().z).toBe(0.5);
    wall = true;
    view.update(0.1);
    expect(player.camera.position.z).toBeLessThan(2);
    view.dispose();
    expect(player.camera.position.z).toBe(0.5);
    expect(scene.children).toHaveLength(0);
  });
  it('uses articulated classic proportions, tracks head direction and animates limbs', () => {
    const scene = new THREE.Scene();
    const player = new Player(new THREE.PerspectiveCamera(), new THREE.Vector3());
    const view = new ThirdPersonView(scene, player, { getBlock: () => BlockId.Air });
    const avatar = scene.getObjectByName('player-avatar')!;
    const head = avatar.getObjectByName('player-head')!;
    const rightArm = avatar.getObjectByName('player-right-arm')!;
    const leftLeg = avatar.getObjectByName('player-left-leg')!;
    const headMesh = head.children[0] as THREE.Mesh<THREE.BoxGeometry>;
    expect(headMesh.geometry.parameters.width).toBeCloseTo(0.45);
    expect(head.position.y + headMesh.position.y + 0.225).toBeCloseTo(1.8);
    player.yaw = 0.5;
    player.pitch = 0.3;
    player.onGround = true;
    player.velocity.set(2, 0, 0);
    view.update(0.1, { swing: 0.8 });
    expect(head.rotation.x).toBeCloseTo(0.3);
    expect(head.rotation.y + avatar.rotation.y).toBeCloseTo(player.yaw);
    expect(rightArm.rotation.x).toBeLessThan(-1);
    expect(leftLeg.rotation.x).not.toBe(0);
    player.crouching = true;
    view.update(0.1, { mounted: true, armor: {
      helmet: { id: ItemId.GoldHelmet, count: 1 }, chestplate: null, leggings: null, boots: null,
    } });
    expect(leftLeg.rotation.x).toBeCloseTo(-1.15);
    expect(head.children.some(child => child instanceof THREE.Mesh && child.visible && child !== headMesh && (child.material as THREE.MeshBasicMaterial).color.getHex() === 0xe5b83a)).toBe(true);
    view.dispose();
  });

});
