import * as THREE from 'three';
import { createWaterQualitySampler } from '../gameplay/WaterQuality';
import type { World } from '../world/World';

/** Adds a per-face quality attribute matching the exact source voxel used for drinking. */
export function applyWaterQualityGeometry(geometry: THREE.BufferGeometry, world: World, originX: number, originZ: number): void {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const quality = new Float32Array(positions.count);
  const cache = new Map<string, number>();
  const qualityAt = createWaterQualitySampler(world);
  // Chunk meshing emits four independent vertices per voxel face.
  for (let i = 0; i + 3 < positions.count; i += 4) {
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 4; j++) {
      x += positions.getX(i + j); y += positions.getY(i + j); z += positions.getZ(i + j);
    }
    const wx = Math.floor(originX + x / 4 - normals.getX(i) * 0.01);
    const wy = Math.floor(y / 4 - normals.getY(i) * 0.01);
    const wz = Math.floor(originZ + z / 4 - normals.getZ(i) * 0.01);
    const key = `${wx},${wy},${wz}`;
    let value = cache.get(key);
    if (value === undefined) {
      const kind = qualityAt(wx, wy, wz);
      value = kind === 'fresh' ? 0 : kind === 'murky' ? 1 : 2;
      cache.set(key, value);
    }
    quality.fill(value, i, i + 4);
  }
  geometry.setAttribute('waterQuality', new THREE.BufferAttribute(quality, 1));
}

/** Modify the existing voxel shader, after any optional reflection/refraction treatment. */
export function installWaterQualityMaterial(material: THREE.MeshBasicMaterial): void {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    shader.vertexShader = `attribute float waterQuality;\nvarying float vWaterQuality;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWaterQuality = waterQuality;');
    shader.fragmentShader = `varying float vWaterQuality;\n${shader.fragmentShader}`
      .replace('#include <alphatest_fragment>', `
        float murky = step(0.5, vWaterQuality);
        float tainted = step(1.5, vWaterQuality);
        float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 dirtyColor = lum * mix(vec3(1.05, 0.95, 0.28), vec3(0.58, 0.76, 0.18), tainted);
        diffuseColor.rgb = mix(diffuseColor.rgb, dirtyColor, murky * 0.85);
        diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.93), murky);
        #include <alphatest_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}-water-quality-v1`;
  material.needsUpdate = true;
}
