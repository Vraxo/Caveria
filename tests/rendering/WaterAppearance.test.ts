import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyWaterQualityGeometry, installWaterQualityMaterial } from '../../src/rendering/WaterAppearance';
import { getWaterQuality } from '../../src/gameplay/WaterQuality';
import { applyVoxelLightingShader, createVoxelLightUniforms } from '../../src/rendering/VoxelMaterial';
import type { World } from '../../src/world/World';

const world = { terrainGen: {
  getSurfaceHeight: () => 30,
  getSurfaceBiomeDefinition: () => ({ surfaceWater: 'murky' }),
} } as unknown as World;

describe('water quality appearance', () => {
  it('assigns each face the same quality as the source voxel, including negative chunks', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 30.88, 0, 1, 30.88, 0, 1, 30.88, 1, 0, 30.88, 1,
      1, 8, 0, 1, 8, 1, 1, 8.88, 1, 1, 8.88, 0,
    ], 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
      1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    ], 3));
    applyWaterQualityGeometry(geometry, world, -16, -16);
    const values = geometry.getAttribute('waterQuality');
    const encode = (kind: string) => kind === 'fresh' ? 0 : kind === 'murky' ? 1 : 2;
    expect(values.getX(0)).toBe(encode(getWaterQuality(world, -16, 30, -16)));
    expect(values.getX(4)).toBe(encode(getWaterQuality(world, -16, 8, -16)));
    expect(values.getX(4)).toBe(2);
    expect(values.getX(7)).toBe(values.getX(4));
  });

  it('keeps voxel lighting and installs a quality tint and opacity', () => {
    const material = new THREE.MeshBasicMaterial();
    applyVoxelLightingShader(material, createVoxelLightUniforms(), 'water');
    installWaterQualityMaterial(material);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>\n#include <alphatest_fragment>' };
    material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('waterQuality');
    expect(shader.fragmentShader).toContain('vec3 skyLight');
    expect(shader.fragmentShader).toContain('dirtyColor');
    expect(shader.fragmentShader).toContain('diffuseColor.a');
  });
});
