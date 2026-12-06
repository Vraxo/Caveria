import * as THREE from 'three';
import { isBlockOpaque } from '../content/BlockQueries';
import type { World } from '../world/World';
import type { DayNightCycle } from './DayNightCycle';

// A compact moving voxel window, stored as horizontal slices in a 2D texture.
const SIZE = 48;
const COLUMNS = 8;
const WIDTH = SIZE * COLUMNS;
const HEIGHT = SIZE * (SIZE / COLUMNS);
const REFRESH_MS = 500;

/** Optional software voxel ray tracing for local, opaque terrain sunlight shadows. */
export class VoxelRayShadows {
  private readonly data = new Uint8Array(WIDTH * HEIGHT * 4);
  private readonly texture = new THREE.DataTexture(this.data, WIDTH, HEIGHT, THREE.RGBAFormat);
  private readonly origin = new THREE.Vector3();
  private readonly sun = new THREE.Vector3();
  private readonly uniforms = {
    caveriaVoxelMap: { value: this.texture },
    caveriaVoxelOrigin: { value: this.origin },
    caveriaRaySun: { value: this.sun },
    caveriaRayStrength: { value: 0 },
  };
  private nextRefresh = 0;
  private readonly oldCompile: THREE.Material['onBeforeCompile'];
  private readonly oldKey: THREE.Material['customProgramCacheKey'];

  constructor(private readonly material: THREE.MeshBasicMaterial,
    private readonly world: Pick<World, 'getBlock'>,
    private readonly camera: THREE.Camera,
    private readonly dayNight: DayNightCycle) {
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.oldCompile = material.onBeforeCompile;
    this.oldKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      this.oldCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = `varying vec3 caveriaRayPosition;\nvarying vec3 caveriaRayNormal;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          caveriaRayPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          caveriaRayNormal = normalize(mat3(modelMatrix) * normal);`);
      shader.fragmentShader = `
        uniform sampler2D caveriaVoxelMap;
        uniform vec3 caveriaVoxelOrigin;
        uniform vec3 caveriaRaySun;
        uniform float caveriaRayStrength;
        varying vec3 caveriaRayPosition;
        varying vec3 caveriaRayNormal;
        float caveriaVoxel(vec3 cell) {
          vec2 pixel = vec2(cell.x + mod(cell.y, 8.0) * 48.0,
                            cell.z + floor(cell.y / 8.0) * 48.0);
          return texture2D(caveriaVoxelMap, (pixel + 0.5) / vec2(384.0, 288.0)).r;
        }
        float caveriaRayShadow() {
          if (caveriaRayStrength <= 0.0) return 1.0;
          vec3 p = caveriaRayPosition + normalize(caveriaRayNormal) * 0.04 - caveriaVoxelOrigin;
          float edge = min(min(min(p.x, p.y), p.z), min(min(48.0-p.x, 48.0-p.y), 48.0-p.z));
          if (edge <= 0.0) return 1.0;
          vec3 dir = caveriaRaySun;
          vec3 cell = floor(p);
          vec3 stepDir = sign(dir);
          vec3 invDir = 1.0 / max(abs(dir), vec3(0.00001));
          vec3 nextEdge = (stepDir * (cell - p) + stepDir * 0.5 + 0.5) * invDir;
          float hit = 0.0;
          for (int i = 0; i < 36; i++) {
            if (nextEdge.x <= nextEdge.y && nextEdge.x <= nextEdge.z) {
              cell.x += stepDir.x; nextEdge.x += invDir.x;
            } else if (nextEdge.y <= nextEdge.z) {
              cell.y += stepDir.y; nextEdge.y += invDir.y;
            } else {
              cell.z += stepDir.z; nextEdge.z += invDir.z;
            }
            if (cell.x < 0.0 || cell.y < 0.0 || cell.z < 0.0 || cell.x >= 48.0 || cell.y >= 48.0 || cell.z >= 48.0) break;
            if (caveriaVoxel(cell) > 0.5) { hit = 1.0; break; }
          }
          return 1.0 - hit * caveriaRayStrength * smoothstep(0.0, 6.0, edge);
        }
      ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 skyLight = skyLevel * uSkyBrightness * uSkyTint;',
        'vec3 skyLight = skyLevel * uSkyBrightness * uSkyTint * caveriaRayShadow();');
    };
    material.customProgramCacheKey = () => `${this.oldKey.call(material)}-voxel-ray-shadows-v1`;
    material.needsUpdate = true;
  }

  update(now: number): void {
    const angle = this.dayNight.timeOfDay * Math.PI * 2;
    const elevation = Math.sin(angle);
    this.sun.set(Math.cos(angle), Math.max(elevation, 0.08), -45 / 175).normalize();
    this.uniforms.caveriaRayStrength.value = THREE.MathUtils.smoothstep(elevation, 0.04, 0.25) * 0.45;
    if (now < this.nextRefresh) return;
    this.nextRefresh = now + REFRESH_MS;
    this.origin.set(Math.floor(this.camera.position.x) - SIZE / 2,
      Math.floor(this.camera.position.y) - SIZE / 2, Math.floor(this.camera.position.z) - SIZE / 2);
    for (let y = 0; y < SIZE; y++) for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
      const pixelX = x + (y % COLUMNS) * SIZE;
      const pixelY = z + Math.floor(y / COLUMNS) * SIZE;
      const offset = (pixelY * WIDTH + pixelX) * 4;
      this.data[offset] = isBlockOpaque(this.world.getBlock(this.origin.x + x, this.origin.y + y, this.origin.z + z)) ? 255 : 0;
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.material.onBeforeCompile = this.oldCompile;
    this.material.customProgramCacheKey = this.oldKey;
    this.material.needsUpdate = true;
    this.texture.dispose();
  }
}
