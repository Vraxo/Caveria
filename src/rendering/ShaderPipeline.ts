import * as THREE from 'three';
import type { DayNightCycle } from './DayNightCycle';
import { BlockId } from '../content/BlockId';
import type { World } from '../world/World';

const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

type VoxelMaterials = { opaque: THREE.MeshBasicMaterial; water: THREE.MeshBasicMaterial };

/** Opt-in water shading. The normal renderer is untouched when off. */
export class ShaderPipeline {
  private readonly reflection = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly refraction = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly reflectionCamera = new THREE.PerspectiveCamera();
  private readonly reflectionMatrix = new THREE.Matrix4();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly uniforms = {
    caveriaWaterTime: { value: 0 },
    caveriaReflection: { value: this.reflection.texture },
    caveriaRefraction: { value: this.refraction.texture },
    caveriaReflectionMatrix: { value: this.reflectionMatrix },
    caveriaScreenSize: { value: new THREE.Vector2(1, 1) },
    caveriaWaterHeight: { value: -10000 },
    caveriaWaterCapture: { value: 0 },
  };
  private readonly size = new THREE.Vector2();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private waterHeight: number | null = null;
  private nextWaterScan = 0;
  private readonly restoreMaterials: (() => void)[] = [];
  private captureStrength = 0;
  private lastRenderTime: number | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly materials: VoxelMaterials,
    _dayNight: DayNightCycle,
    private readonly world: Pick<World, 'getBlock'>,
    _getCreatureRoots: () => THREE.Object3D[],
  ) {
    this.patchMaterial(materials.water);
    this.renderer.getDrawingBufferSize(this.size);
    this.resizeTargets(this.size.x, this.size.y);
  }

  private patchMaterial(material: THREE.MeshBasicMaterial): void {
    const previousCompile = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      previousCompile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = `varying vec3 caveriaWorldPosition;\nvarying vec3 caveriaWorldNormal;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          caveriaWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          caveriaWorldNormal = normalize(mat3(modelMatrix) * normal);`);
      shader.fragmentShader = `
        uniform float caveriaWaterTime;
        uniform sampler2D caveriaReflection;
        uniform sampler2D caveriaRefraction;
        uniform mat4 caveriaReflectionMatrix;
        uniform float caveriaWaterHeight;
        uniform float caveriaWaterCapture;
        uniform vec2 caveriaScreenSize;
        varying vec3 caveriaWorldPosition;
        varying vec3 caveriaWorldNormal;
      ` + shader.fragmentShader;
      {
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
          // Screen-space transmission and a planar reflected scene, perturbed by ripples.
          vec3 viewDir = normalize(cameraPosition - caveriaWorldPosition);
          float surface = smoothstep(0.5, 0.95, caveriaWorldNormal.y);
          float waveX = sin(caveriaWorldPosition.x * 1.8 + caveriaWaterTime * 1.1);
          float waveZ = cos(caveriaWorldPosition.z * 1.45 - caveriaWaterTime * 0.85);
          vec2 ripple = vec2(waveX, waveZ) * 0.004;
          float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(viewDir, normalize(caveriaWorldNormal))), 5.0);
          float distanceFade = 1.0 - smoothstep(12.0, 22.0, distance(cameraPosition, caveriaWorldPosition));
          float useCapture = surface * caveriaWaterCapture * distanceFade * (1.0 - smoothstep(0.05, 0.4, abs(caveriaWorldPosition.y - caveriaWaterHeight)));
          // The distant and uncaptured surfaces retain a subtle animated water treatment.
          diffuseColor.rgb *= 1.0 + surface * (waveX + waveZ) * 0.025;
          vec2 screenUV = clamp(gl_FragCoord.xy / caveriaScreenSize + ripple, 0.001, 0.999);
          vec3 transmission = texture2D(caveriaRefraction, screenUV).rgb;
          transmission = mix(transmission, diffuseColor.rgb, 0.28);
          vec4 reflectionCoord = caveriaReflectionMatrix * vec4(caveriaWorldPosition, 1.0);
          vec2 reflectedUV = reflectionCoord.xy / reflectionCoord.w + ripple;
          float inside = step(0.0, reflectedUV.x) * step(reflectedUV.x, 1.0) * step(0.0, reflectedUV.y) * step(reflectedUV.y, 1.0) * step(0.0, reflectionCoord.w);
          vec3 reflectionColor = texture2D(caveriaReflection, clamp(reflectedUV, 0.001, 0.999)).rgb;
          vec3 waterColor = mix(transmission, reflectionColor, fresnel * inside);
          diffuseColor.rgb = mix(diffuseColor.rgb, waterColor, useCapture);
          diffuseColor.a = mix(diffuseColor.a, 1.0, useCapture);
          #include <alphamap_fragment>`);
      }
    };
    material.customProgramCacheKey = () => `${previousKey.call(material)}-caveria-enhanced-water-v2`;
    material.needsUpdate = true;
    this.restoreMaterials.push(() => {
      material.onBeforeCompile = previousCompile;
      material.customProgramCacheKey = previousKey;
      material.needsUpdate = true;
    });
  }

  /** Find the nearest exposed water surface at sampled columns, at most twice a second. */
  private findWaterHeight(): number | null {
    const p = this.camera.position;
    let best: number | null = null;
    let bestScore = Infinity;
    for (let dx = -24; dx <= 24; dx += 4) for (let dz = -24; dz <= 24; dz += 4) {
      for (let dy = -24; dy <= 8; dy++) {
        const x = Math.floor(p.x + dx), y = Math.floor(p.y + dy), z = Math.floor(p.z + dz);
        if (this.world.getBlock(x, y, z) !== BlockId.Water || this.world.getBlock(x, y + 1, z) === BlockId.Water) continue;
        const score = dx * dx + dz * dz + dy * dy;
        if (score < bestScore) { bestScore = score; best = y + 0.88; }
      }
    }
    return best;
  }

  private resizeTargets(width: number, height: number): void {
    this.uniforms.caveriaScreenSize.value.set(Math.max(1, width), Math.max(1, height));
    this.reflection.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
    this.refraction.setSize(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2)));
  }

  private captureWater(height: number): void {
    const previousTarget = this.renderer.getRenderTarget();
    const waterVisible = this.materials.water.visible;
    const cameraVisible = this.camera.visible;
    const planes = this.renderer.clippingPlanes;
    const hidden: THREE.Object3D[] = [];
    try {
      this.materials.water.visible = false;
      this.camera.visible = false; // hide the first-person item from captures
      this.scene.traverse((object) => {
        if (object.userData.excludeFromWaterReflection && object.visible) {
          object.visible = false;
          hidden.push(object);
        }
      });
      this.renderer.setRenderTarget(this.refraction);
      this.renderer.render(this.scene, this.camera);

      this.reflectionCamera.copy(this.camera, false);
      this.reflectionCamera.position.copy(this.camera.position);
      this.reflectionCamera.position.y = 2 * height - this.camera.position.y;
      this.camera.getWorldDirection(this.forward);
      this.forward.y *= -1;
      this.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.up.y *= -1;
      this.reflectionCamera.up.copy(this.up);
      this.reflectionCamera.lookAt(this.reflectionCamera.position.clone().add(this.forward));
      this.reflectionCamera.updateMatrixWorld();
      this.reflectionMatrix.copy(BIAS_MATRIX).multiply(this.reflectionCamera.projectionMatrix).multiply(this.reflectionCamera.matrixWorldInverse);
      this.clipPlane.constant = -height + 0.02;
      this.renderer.clippingPlanes = [this.clipPlane];
      this.renderer.setRenderTarget(this.reflection);
      this.renderer.render(this.scene, this.reflectionCamera);
    } finally {
      for (const object of hidden) object.visible = true;
      this.renderer.clippingPlanes = planes;
      this.camera.visible = cameraVisible;
      this.materials.water.visible = waterVisible;
      this.renderer.setRenderTarget(previousTarget);
    }
  }

  render(): void {
    const now = performance.now();
    const dt = this.lastRenderTime === null ? 0 : Math.min((now - this.lastRenderTime) / 1000, 0.1);
    this.lastRenderTime = now;
    if (now >= this.nextWaterScan) {
      this.waterHeight = this.findWaterHeight();
      this.nextWaterScan = now + 500;
    }
    const hasWater = this.waterHeight !== null && this.camera.position.y > this.waterHeight + 0.05;
    const target = hasWater ? 1 : 0;
    this.captureStrength += (target - this.captureStrength) * (1 - Math.exp(-4 * dt));
    if (hasWater) {
      this.uniforms.caveriaWaterHeight.value = this.waterHeight!;
      this.captureWater(this.waterHeight!);
    } else if (this.captureStrength > 0.001 && this.uniforms.caveriaWaterHeight.value > -9999) {
      this.captureWater(this.uniforms.caveriaWaterHeight.value);
    }
    this.uniforms.caveriaWaterCapture.value = this.captureStrength;
    this.uniforms.caveriaWaterTime.value = now / 1000;
    this.renderer.render(this.scene, this.camera);
  }

  setSize(_width: number, _height: number): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.resizeTargets(this.size.x, this.size.y);
  }
  dispose(): void {
    this.restoreMaterials.forEach((restore) => restore());
    this.reflection.dispose();
    this.refraction.dispose();
  }
}
