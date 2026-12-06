import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CloudLayer } from '../../src/rendering/CloudLayer';

describe('CloudLayer', () => {
  it('grows denser and darker with cloud cover and reflects day-night brightness', () => {
    const scene = new THREE.Scene();
    const clouds = new CloudLayer(scene);
    clouds.update(0, new THREE.Vector3(), 0, 1);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const material = mesh.material as THREE.MeshBasicMaterial;
    const clearCount = mesh.count;
    const clearRed = material.color.r;
    clouds.update(0, new THREE.Vector3(), 1, 1);
    expect(mesh.count).toBeGreaterThan(clearCount);
    expect(material.color.r).toBeLessThan(clearRed);
    const stormRed = material.color.r;
    clouds.update(0, new THREE.Vector3(), 1, 0.14);
    expect(material.color.r).toBeLessThan(stormRed);
  });
});
