import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BlockId } from '../../src/content/BlockId';
import type { DayNightCycle } from '../../src/rendering/DayNightCycle';
import { VoxelRayShadows } from '../../src/rendering/VoxelRayShadows';
import { applyVoxelLightingShader, createVoxelLightUniforms } from '../../src/rendering/VoxelMaterial';

describe('voxel ray shadows', () => {
  it('uploads nearby opaque voxels, traces sunlight, throttles updates and restores the material', () => {
    const material = new THREE.MeshBasicMaterial();
    applyVoxelLightingShader(material, createVoxelLightUniforms(), 'terrain');
    const original = material.onBeforeCompile;
    const getBlock = vi.fn((x: number, y: number, z: number) => x === 0 && y === 0 && z === 0 ? BlockId.Stone : BlockId.Air);
    const camera = new THREE.PerspectiveCamera();
    const day = { timeOfDay: 0.25 } as DayNightCycle;
    const shadows = new VoxelRayShadows(material, { getBlock }, camera, day);
    const shader = { uniforms: {} as Record<string, { value: any }>, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
    material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('caveriaRayShadow()');
    expect(shader.fragmentShader).toContain('skyLevel * uSkyBrightness * uSkyTint * caveriaRayShadow()');
    shadows.update(1000);
    expect(getBlock).toHaveBeenCalledTimes(48 ** 3);
    const texture = shader.uniforms.caveriaVoxelMap.value as THREE.DataTexture;
    const x = 24 + (24 % 8) * 48, y = 24 + Math.floor(24 / 8) * 48;
    expect((texture.image.data as Uint8Array)[(y * 384 + x) * 4]).toBe(255);
    shadows.update(1100);
    expect(getBlock).toHaveBeenCalledTimes(48 ** 3);
    day.timeOfDay = 0.75;
    shadows.update(1101);
    expect(shader.uniforms.caveriaRayStrength.value).toBe(0);
    shadows.dispose();
    expect(material.onBeforeCompile).toBe(original);
  });
});
