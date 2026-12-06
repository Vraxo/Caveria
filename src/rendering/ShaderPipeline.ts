import * as THREE from 'three';
import type { DayNightCycle } from './DayNightCycle';
import { BlockId } from '../content/BlockId';
import type { World } from '../world/World';

const SHADOW_SIZE = 1024;
const SHADOW_RADIUS = 48;
const BIAS_MATRIX = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

type VoxelMaterials = { opaque: THREE.MeshBasicMaterial; water: THREE.MeshBasicMaterial };

/** Opt-in terrain shadows and water shading. The normal renderer is untouched when off. */
export class ShaderPipeline {
  private readonly target = new THREE.WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, {
    depthBuffer: true,
    depthTexture: new THREE.DepthTexture(SHADOW_SIZE, SHADOW_SIZE, THREE.UnsignedIntType),
  });
  private readonly reflection = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly refraction = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly reflectionCamera = new THREE.PerspectiveCamera();
  private readonly reflectionMatrix = new THREE.Matrix4();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly shadowCamera = new THREE.OrthographicCamera(
    -SHADOW_RADIUS, SHADOW_RADIUS, SHADOW_RADIUS, -SHADOW_RADIUS, 1, 260
  );
  private readonly depthMaterial: THREE.MeshDepthMaterial;
  private readonly shadowMatrix = new THREE.Matrix4();
  private readonly uniforms = {
    caveriaShadowMap: { value: this.target.depthTexture },
    caveriaShadowMatrix: { value: this.shadowMatrix },
    caveriaShadowStrength: { value: 0 },
    caveriaWaterTime: { value: 0 },
    caveriaReflection: { value: this.reflection.texture },
    caveriaRefraction: { value: this.refraction.texture },
    caveriaReflectionMatrix: { value: this.reflectionMatrix },
    caveriaScreenSize: { value: new THREE.Vector2(1, 1) },
    caveriaWaterHeight: { value: -10000 },
    caveriaWaterCapture: { value: 0 },
  };
  private readonly creatureDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private readonly creatureMaterials = new Map<THREE.Material, () => void>();
  private readonly creatureLayers = new Set<THREE.Object3D>();
  private readonly size = new THREE.Vector2();
  private readonly forward = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private waterHeight: number | null = null;
  private nextWaterScan = 0;
  private readonly restoreMaterials: (() => void)[] = [];
  private readonly oldClearColor = new THREE.Color();
  private readonly sunDirection = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly materials: VoxelMaterials,
    private readonly dayNight: DayNightCycle,
    private readonly world: Pick<World, 'getBlock'>,
    private readonly getCreatureRoots: () => THREE.Object3D[],
  ) {
    this.shadowCamera.layers.set(1);
    this.depthMaterial = new THREE.MeshDepthMaterial({
      map: materials.opaque.map,
      alphaTest: materials.opaque.alphaTest,
      side: THREE.DoubleSide,
    });
    this.patchMaterial(materials.opaque, false);
    this.patchMaterial(materials.water, true);
    this.renderer.getDrawingBufferSize(this.size);
    this.resizeTargets(this.size.x, this.size.y);
  }

  private patchMaterial(material: THREE.MeshBasicMaterial, water: boolean): void {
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
        uniform sampler2D caveriaShadowMap;
        uniform mat4 caveriaShadowMatrix;
        uniform float caveriaShadowStrength;
        uniform float caveriaWaterTime;
        uniform sampler2D caveriaReflection;
        uniform sampler2D caveriaRefraction;
        uniform mat4 caveriaReflectionMatrix;
        uniform vec2 caveriaScreenSize;
        uniform float caveriaWaterHeight;
        uniform float caveriaWaterCapture;
        varying vec3 caveriaWorldPosition;
        varying vec3 caveriaWorldNormal;
        float caveriaShadow() {
          vec3 p = (caveriaShadowMatrix * vec4(caveriaWorldPosition, 1.0)).xyz;
          if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z <= 0.0 || p.z >= 1.0) return 1.0;
          float lit = 0.0;
          for (int x = -1; x <= 1; x++) {
            for (int y = -1; y <= 1; y++) {
              float d = texture2D(caveriaShadowMap, p.xy + vec2(float(x), float(y)) / 1024.0).r;
              lit += p.z - 0.0015 <= d ? 1.0 : 0.0;
            }
          }
          return mix(1.0, lit / 9.0, caveriaShadowStrength);
        }
      ` + shader.fragmentShader;
      // Attenuate skylight only, preserving emissive torch light in shadow.
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 skyLight = skyLevel * uSkyBrightness * uSkyTint;',
        'vec3 skyLight = skyLevel * uSkyBrightness * uSkyTint * caveriaShadow();'
      );
      if (water) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
          // Screen-space transmission and a planar reflected scene, perturbed by ripples.
          vec3 viewDir = normalize(cameraPosition - caveriaWorldPosition);
          float surface = smoothstep(0.5, 0.95, caveriaWorldNormal.y);
          float waveX = sin(caveriaWorldPosition.x * 1.8 + caveriaWaterTime * 1.1);
          float waveZ = cos(caveriaWorldPosition.z * 1.45 - caveriaWaterTime * 0.85);
          vec2 ripple = vec2(waveX, waveZ) * 0.004;
          float fresnel = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(viewDir, normalize(caveriaWorldNormal))), 5.0);
          float useCapture = surface * caveriaWaterCapture * (1.0 - smoothstep(0.05, 0.4, abs(caveriaWorldPosition.y - caveriaWaterHeight)));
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
    material.customProgramCacheKey = () => `${previousKey.call(material)}-caveria-enhanced-${water ? 'water' : 'terrain'}-v1`;
    material.needsUpdate = true;
    this.restoreMaterials.push(() => {
      material.onBeforeCompile = previousCompile;
      material.customProgramCacheKey = previousKey;
      material.needsUpdate = true;
    });
  }

  private prepareCreatures(): void {
    const activeMeshes = new Set<THREE.Object3D>();
    const activeMaterials = new Set<THREE.Material>();
    for (const root of this.getCreatureRoots()) {
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        activeMeshes.add(object);
        if (!object.layers.isEnabled(2)) {
          object.layers.enable(2);
          this.creatureLayers.add(object);
        }
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!(material instanceof THREE.MeshBasicMaterial)) continue;
          activeMaterials.add(material);
          if (this.creatureMaterials.has(material)) continue;
          const originalCompile = material.onBeforeCompile;
          const originalKey = material.customProgramCacheKey;
          material.onBeforeCompile = (shader, renderer) => {
            originalCompile.call(material, shader, renderer);
            Object.assign(shader.uniforms, this.uniforms);
            shader.vertexShader = `varying vec3 caveriaCreaturePosition;\n${shader.vertexShader}`
              .replace('#include <begin_vertex>', `#include <begin_vertex>
                caveriaCreaturePosition = (modelMatrix * vec4(position, 1.0)).xyz;`);
            shader.fragmentShader = `
              varying vec3 caveriaCreaturePosition;
              uniform sampler2D caveriaShadowMap;
              uniform mat4 caveriaShadowMatrix;
              uniform float caveriaShadowStrength;
              float creatureShadow() {
                vec3 p = (caveriaShadowMatrix * vec4(caveriaCreaturePosition, 1.0)).xyz;
                if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z <= 0.0 || p.z >= 1.0) return 1.0;
                float lit = 0.0;
                for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
                  float d = texture2D(caveriaShadowMap, p.xy + vec2(float(x), float(y)) / 1024.0).r;
                  lit += p.z - 0.0015 <= d ? 1.0 : 0.0;
                }
                return mix(1.0, lit / 9.0, caveriaShadowStrength);
              }
            ` + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
              '#include <color_fragment>\n diffuseColor.rgb *= creatureShadow();');
          };
          material.customProgramCacheKey = () => `${originalKey.call(material)}-creature-shadow-v1`;
          material.needsUpdate = true;
          this.creatureMaterials.set(material, () => {
            material.onBeforeCompile = originalCompile;
            material.customProgramCacheKey = originalKey;
            material.needsUpdate = true;
          });
        }
      });
    }
    for (const mesh of this.creatureLayers) {
      if (!activeMeshes.has(mesh)) { mesh.layers.disable(2); this.creatureLayers.delete(mesh); }
    }
    for (const [material, restore] of this.creatureMaterials) {
      if (!activeMaterials.has(material)) { restore(); this.creatureMaterials.delete(material); }
    }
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
    try {
      this.materials.water.visible = false;
      this.camera.visible = false; // hide the first-person item from captures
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
      this.renderer.clippingPlanes = planes;
      this.camera.visible = cameraVisible;
      this.materials.water.visible = waterVisible;
      this.renderer.setRenderTarget(previousTarget);
    }
  }

  render(): void {
    this.prepareCreatures();
    const now = performance.now();
    if (now >= this.nextWaterScan) {
      this.waterHeight = this.findWaterHeight();
      this.nextWaterScan = now + 500;
    }
    const hasWaterCapture = this.waterHeight !== null && this.camera.position.y > this.waterHeight + 0.05;
    this.uniforms.caveriaWaterCapture.value = hasWaterCapture ? 1 : 0;
    if (hasWaterCapture) this.uniforms.caveriaWaterHeight.value = this.waterHeight!;
    const angle = this.dayNight.timeOfDay * Math.PI * 2;
    const elevation = Math.sin(angle);
    this.uniforms.caveriaShadowStrength.value = THREE.MathUtils.smoothstep(elevation, 0.04, 0.25) * 0.62;
    this.uniforms.caveriaWaterTime.value = performance.now() / 1000;
    if (this.uniforms.caveriaShadowStrength.value > 0) {
      this.sunDirection.set(Math.cos(angle), Math.max(elevation, 0.08), -45 / 175).normalize();
      this.shadowCamera.position.copy(this.camera.position).addScaledVector(this.sunDirection, 110);
      this.shadowCamera.lookAt(this.camera.position);
      this.shadowCamera.updateMatrixWorld();
      this.shadowMatrix.copy(BIAS_MATRIX).multiply(this.shadowCamera.projectionMatrix).multiply(this.shadowCamera.matrixWorldInverse);
      const oldTarget = this.renderer.getRenderTarget();
      const oldOverride = this.scene.overrideMaterial;
      const oldAlpha = this.renderer.getClearAlpha();
      const oldAutoClear = this.renderer.autoClear;
      this.renderer.getClearColor(this.oldClearColor);
      try {
        this.scene.overrideMaterial = this.depthMaterial;
        this.renderer.setRenderTarget(this.target);
        this.renderer.setClearColor(0xffffff, 1);
        this.renderer.clear();
        this.shadowCamera.layers.set(1);
        this.renderer.render(this.scene, this.shadowCamera);
        this.renderer.autoClear = false;
        this.shadowCamera.layers.set(2);
        this.scene.overrideMaterial = this.creatureDepthMaterial;
        this.renderer.render(this.scene, this.shadowCamera);
      } finally {
        this.renderer.autoClear = oldAutoClear;
        this.scene.overrideMaterial = oldOverride;
        this.renderer.setRenderTarget(oldTarget);
        this.renderer.setClearColor(this.oldClearColor, oldAlpha);
      }
    }
    if (hasWaterCapture) this.captureWater(this.waterHeight!);
    this.renderer.render(this.scene, this.camera);
  }

  setSize(_width: number, _height: number): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.resizeTargets(this.size.x, this.size.y);
  }
  dispose(): void {
    this.restoreMaterials.forEach((restore) => restore());
    this.creatureMaterials.forEach((restore) => restore());
    this.creatureLayers.forEach((object) => object.layers.disable(2));
    this.creatureMaterials.clear();
    this.creatureLayers.clear();
    this.creatureDepthMaterial.dispose();
    this.reflection.dispose();
    this.refraction.dispose();
    this.depthMaterial.dispose();
    this.target.dispose();
  }
}
