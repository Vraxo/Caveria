import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BlockId } from '../../src/content/BlockId';
import { Player } from '../../src/player/Player';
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
});
