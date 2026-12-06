import * as THREE from 'three';
import type { DayNightCycle } from './DayNightCycle';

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
  };
  private readonly restoreMaterials: (() => void)[] = [];
  private readonly oldClearColor = new THREE.Color();
  private readonly sunDirection = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    materials: VoxelMaterials,
    private readonly dayNight: DayNightCycle,
  ) {
    this.shadowCamera.layers.set(1);
    this.depthMaterial = new THREE.MeshDepthMaterial({
      map: materials.opaque.map,
      alphaTest: materials.opaque.alphaTest,
      side: THREE.DoubleSide,
    });
    this.patchMaterial(materials.opaque, false);
    this.patchMaterial(materials.water, true);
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
          // Animated surface highlights and grazing-angle reflection tint; no geometry displacement.
          vec3 viewDir = normalize(cameraPosition - caveriaWorldPosition);
          float surface = smoothstep(0.5, 0.95, abs(caveriaWorldNormal.y));
          float wave = sin(caveriaWorldPosition.x * 1.8 + caveriaWaterTime * 1.1)
                     * cos(caveriaWorldPosition.z * 1.45 - caveriaWaterTime * 0.85);
          float fresnel = pow(1.0 - abs(dot(viewDir, normalize(caveriaWorldNormal))), 3.0);
          float glint = pow(max(0.0, wave), 8.0) * surface;
          diffuseColor.rgb = mix(diffuseColor.rgb, uSkyTint * uSkyBrightness * 0.55,
                                 surface * fresnel * 0.28);
          diffuseColor.rgb += vec3(0.16, 0.2, 0.22) * glint * uSkyBrightness;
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

  render(): void {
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
      this.renderer.getClearColor(this.oldClearColor);
      try {
        this.scene.overrideMaterial = this.depthMaterial;
        this.renderer.setRenderTarget(this.target);
        this.renderer.setClearColor(0xffffff, 1);
        this.renderer.clear();
        this.renderer.render(this.scene, this.shadowCamera);
      } finally {
        this.scene.overrideMaterial = oldOverride;
        this.renderer.setRenderTarget(oldTarget);
        this.renderer.setClearColor(this.oldClearColor, oldAlpha);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  // Shadow resolution is fixed; the main renderer owns viewport resizing.
  setSize(_width: number, _height: number): void {}
  dispose(): void {
    this.restoreMaterials.forEach((restore) => restore());
    this.depthMaterial.dispose();
    this.target.dispose();
  }
}
