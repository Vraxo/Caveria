import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ShaderPipeline } from '../../src/rendering/ShaderPipeline';
import { BlockId } from '../../src/content/BlockId';
import type { DayNightCycle } from '../../src/rendering/DayNightCycle';

function makeRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  return {
    clippingPlanes: [] as THREE.Plane[],
    getDrawingBufferSize: (out: THREE.Vector2) => out.set(800, 600),
    getRenderTarget: () => target,
    setRenderTarget: vi.fn((value: THREE.WebGLRenderTarget | null) => { target = value; }),
    render: vi.fn(),
  };
}

describe('optional shader pipeline', () => {
  it('fades captures with distance and restores water material on disable', () => {
    const renderer = makeRenderer();
    const opaque = new THREE.MeshBasicMaterial();
    const water = new THREE.MeshBasicMaterial();
    const original = water.onBeforeCompile;
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, new THREE.Scene(), new THREE.PerspectiveCamera(),
      { opaque, water }, { timeOfDay: 0.25 } as DayNightCycle, { getBlock: () => BlockId.Air }, () => []);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <alphamap_fragment>' };
    water.onBeforeCompile(shader as never, renderer as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('smoothstep(12.0, 22.0');
    expect(shader.fragmentShader).toContain('caveriaWaterTime');
    expect(shader.fragmentShader).not.toContain('caveriaShadow');
    pipeline.render();
    expect(renderer.render).toHaveBeenCalledTimes(1);
    pipeline.dispose();
    expect(water.onBeforeCompile).toBe(original);
  });

  it('excludes weather from captures, restores it, and fades capture on discovery and loss', () => {
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const renderer = makeRenderer();
      const camera = new THREE.PerspectiveCamera();
      camera.position.y = 4;
      camera.updateMatrixWorld();
      const scene = new THREE.Scene();
      const weather = new THREE.Points();
      weather.userData.excludeFromWaterReflection = true;
      scene.add(weather);
      const visible: boolean[] = [];
      renderer.render.mockImplementation(() => { visible.push(weather.visible); });
      let hasWater = true;
      const water = new THREE.MeshBasicMaterial();
      const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera,
        { opaque: new THREE.MeshBasicMaterial(), water }, { timeOfDay: 0.75 } as DayNightCycle,
        { getBlock: (_x, y) => hasWater && y === 0 ? BlockId.Water : BlockId.Air }, () => []);
      const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <alphamap_fragment>' };
      water.onBeforeCompile(shader as never, renderer as unknown as THREE.WebGLRenderer);
      pipeline.render();
      expect(visible).toEqual([false, false, true]);
      expect(shader.uniforms.caveriaWaterCapture.value).toBe(0);
      now += 100;
      pipeline.render();
      const strength = shader.uniforms.caveriaWaterCapture.value;
      expect(strength).toBeGreaterThan(0);
      hasWater = false;
      now += 500;
      pipeline.render();
      expect(shader.uniforms.caveriaWaterCapture.value).toBeLessThan(strength);
      expect(weather.visible).toBe(true);
      expect(renderer.getRenderTarget()).toBeNull();
      pipeline.dispose();
    } finally { clock.mockRestore(); }
  });

  it('restores state when a water capture fails', () => {
    const renderer = makeRenderer();
    const camera = new THREE.PerspectiveCamera(); camera.position.y = 4;
    const scene = new THREE.Scene();
    const weather = new THREE.Points(); weather.userData.excludeFromWaterReflection = true; scene.add(weather);
    const water = new THREE.MeshBasicMaterial();
    const planes = [new THREE.Plane()]; renderer.clippingPlanes = planes;
    renderer.render.mockImplementation(() => { throw new Error('capture failed'); });
    const pipeline = new ShaderPipeline(renderer as unknown as THREE.WebGLRenderer, scene, camera,
      { opaque: new THREE.MeshBasicMaterial(), water }, { timeOfDay: 0.75 } as DayNightCycle,
      { getBlock: (_x, y) => y === 0 ? BlockId.Water : BlockId.Air }, () => []);
    expect(() => pipeline.render()).toThrow('capture failed');
    expect(weather.visible).toBe(true);
    expect(camera.visible).toBe(true);
    expect(water.visible).toBe(true);
    expect(renderer.clippingPlanes).toBe(planes);
    expect(renderer.getRenderTarget()).toBeNull();
    pipeline.dispose();
  });
});
