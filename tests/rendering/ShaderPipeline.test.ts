import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ShaderPipeline } from '../../src/rendering/ShaderPipeline';
import { applyVoxelLightingShader, createVoxelLightUniforms } from '../../src/rendering/VoxelMaterial';
import type { DayNightCycle } from '../../src/rendering/DayNightCycle';

function makeRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  const clear = new THREE.Color(0x123456);
  return {
    getRenderTarget: () => target,
    setRenderTarget: vi.fn((value: THREE.WebGLRenderTarget | null) => { target = value; }),
    getClearAlpha: () => 1,
    getClearColor: (out: THREE.Color) => out.copy(clear),
    setClearColor: vi.fn(), clear: vi.fn(), render: vi.fn(),
  };
}

describe('optional shader pipeline', () => {
  it('adds terrain shadow and water code and restores original materials on disable', () => {
    const renderer = makeRenderer();
    const opaque = new THREE.MeshBasicMaterial();
    const water = new THREE.MeshBasicMaterial();
    const uniforms = createVoxelLightUniforms();
    applyVoxelLightingShader(opaque, uniforms, 'opaque');
    applyVoxelLightingShader(water, uniforms, 'water');
    const originalOpaque = opaque.onBeforeCompile;
    const originalWater = water.onBeforeCompile;
    const day = { timeOfDay: 0.25 } as DayNightCycle;
    const scene = new THREE.Scene();
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, new THREE.PerspectiveCamera(), { opaque, water }, day);
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>\n#include <alphamap_fragment>',
    };
    water.onBeforeCompile(shader as never, renderer as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('caveriaShadow()');
    expect(shader.fragmentShader).toContain('caveriaWaterTime');
    expect(shader.fragmentShader).toContain('float glint');
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(scene.overrideMaterial).toBeNull();
    expect(renderer.getRenderTarget()).toBeNull();
    day.timeOfDay = 0.75;
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(3); // night skips the depth pass
    pipeline.dispose();
    expect(opaque.onBeforeCompile).toBe(originalOpaque);
    expect(water.onBeforeCompile).toBe(originalWater);
  });
});
