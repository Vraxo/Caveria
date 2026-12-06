import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ShaderPipeline } from '../../src/rendering/ShaderPipeline';
import { applyVoxelLightingShader, createVoxelLightUniforms } from '../../src/rendering/VoxelMaterial';
import { BlockId } from '../../src/content/BlockId';
import type { DayNightCycle } from '../../src/rendering/DayNightCycle';

function makeRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  const clear = new THREE.Color(0x123456);
  return {
    autoClear: true,
    clippingPlanes: [] as THREE.Plane[],
    getDrawingBufferSize: (out: THREE.Vector2) => out.set(800, 600),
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
    const creature = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const creatureOriginal = creature.material.onBeforeCompile;
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, new THREE.PerspectiveCamera(), { opaque, water }, day, { getBlock: () => 0 }, () => [creature]);
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <color_fragment>\n#include <alphamap_fragment>',
    };
    water.onBeforeCompile(shader as never, renderer as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('caveriaShadow()');
    expect(shader.fragmentShader).toContain('caveriaWaterTime');
    expect(shader.fragmentShader).toContain('caveriaReflection');
    expect(shader.fragmentShader).toContain('caveriaRefraction');
    const terrainShader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
    opaque.onBeforeCompile(terrainShader as never, renderer as unknown as THREE.WebGLRenderer);
    expect(terrainShader.fragmentShader).toContain('combinedLight * caveriaAmbient()');
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(5);
    expect(creature.layers.isEnabled(2)).toBe(true);
    expect(creature.material.onBeforeCompile).not.toBe(creatureOriginal);
    expect(scene.overrideMaterial).toBeNull();
    expect(renderer.getRenderTarget()).toBeNull();
    day.timeOfDay = 0.75;
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(8); // night skips the sun-shadow pass
    pipeline.dispose();
    expect(opaque.onBeforeCompile).toBe(originalOpaque);
    expect(water.onBeforeCompile).toBe(originalWater);
    expect(creature.material.onBeforeCompile).toBe(creatureOriginal);
    expect(creature.layers.isEnabled(2)).toBe(false);
  });
  it('captures and restores reflection and refraction state for nearby water', () => {
    const renderer = makeRenderer();
    const opaque = new THREE.MeshBasicMaterial();
    const water = new THREE.MeshBasicMaterial();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 4, 0);
    camera.updateMatrixWorld();
    const scene = new THREE.Scene();
    const plane = new THREE.Plane();
    renderer.clippingPlanes = [plane];
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera,
      { opaque, water }, { timeOfDay: 0.75 } as DayNightCycle,
      { getBlock: (_x, y, _z) => y === 0 ? BlockId.Water : BlockId.Air }, () => []);
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(5); // refraction, reflection, two ambient depth draws, final
    expect(renderer.clippingPlanes).toEqual([plane]);
    expect(renderer.getRenderTarget()).toBeNull();
    expect(camera.visible).toBe(true);
    expect(water.visible).toBe(true);
    pipeline.setSize(500, 300);
    pipeline.dispose();
  });

  it('restores renderer and water state if a capture fails', () => {
    const renderer = makeRenderer();
    const opaque = new THREE.MeshBasicMaterial();
    const water = new THREE.MeshBasicMaterial();
    const camera = new THREE.PerspectiveCamera();
    camera.position.y = 4;
    const scene = new THREE.Scene();
    const originalPlanes = [new THREE.Plane()];
    renderer.clippingPlanes = originalPlanes;
    renderer.render.mockImplementation(() => { throw new Error('capture failed'); });
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera,
      { opaque, water }, { timeOfDay: 0.75 } as DayNightCycle,
      { getBlock: (_x, y, _z) => y === 0 ? BlockId.Water : BlockId.Air }, () => []);
    expect(() => pipeline.render()).toThrow('capture failed');
    expect(renderer.clippingPlanes).toBe(originalPlanes);
    expect(renderer.getRenderTarget()).toBeNull();
    expect(camera.visible).toBe(true);
    expect(water.visible).toBe(true);
    pipeline.dispose();
  });

  it('restores camera layers and renderer state when ambient depth rendering fails', () => {
    const renderer = makeRenderer();
    const camera = new THREE.PerspectiveCamera();
    camera.layers.enable(4);
    const originalLayers = camera.layers.mask;
    const scene = new THREE.Scene();
    renderer.render.mockImplementation(() => { throw new Error('ambient failed'); });
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera,
      { opaque: new THREE.MeshBasicMaterial(), water: new THREE.MeshBasicMaterial() },
      { timeOfDay: 0.75 } as DayNightCycle, { getBlock: () => BlockId.Air }, () => []);
    expect(() => pipeline.render()).toThrow('ambient failed');
    expect(camera.layers.mask).toBe(originalLayers);
    expect(camera.visible).toBe(true);
    expect(renderer.getRenderTarget()).toBeNull();
    expect(renderer.autoClear).toBe(true);
    expect(scene.overrideMaterial).toBeNull();
    pipeline.dispose();
  });

});
