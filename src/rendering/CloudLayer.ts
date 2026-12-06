import * as THREE from 'three';

/** Deterministic, drifting voxel cloud layer, with weather-driven density and tint. */
export class CloudLayer {
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
  private readonly clouds = new THREE.InstancedMesh(this.geometry, this.material, 225);
  private readonly transform = new THREE.Object3D();
  private elapsed = 0;
  constructor(scene: THREE.Scene) {
    this.clouds.count = 0;
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 0;
    scene.add(this.clouds);
  }
  update(dt: number, position: THREE.Vector3, coverage: number, brightness: number): void {
    this.elapsed += dt;
    const weather = THREE.MathUtils.clamp(coverage, 0, 1);
    const cx = Math.floor((position.x - this.elapsed * 0.8) / 28);
    const cz = Math.floor(position.z / 28);
    let count = 0;
    for (let x = -7; x <= 7; x++) for (let z = -7; z <= 7; z++) {
      const gx = cx + x, gz = cz + z;
      let hash = Math.imul(gx, 374761393) ^ Math.imul(gz, 668265263);
      hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
      if ((hash % 1000) / 1000 > 0.25 + weather * 0.68) continue;
      this.transform.position.set(gx * 28 + this.elapsed * 0.8, 145 + (hash % 4), gz * 28);
      this.transform.scale.set(15 + (hash % 12), 2.5 + weather * 2, 10 + ((hash >>> 5) % 11));
      this.transform.updateMatrix();
      this.clouds.setMatrixAt(count++, this.transform.matrix);
    }
    this.clouds.count = count;
    this.clouds.instanceMatrix.needsUpdate = true;
    const light = THREE.MathUtils.clamp(0.25 + brightness * 0.75, 0.2, 1);
    this.material.color.setRGB(light * (1 - weather * 0.27), light * (1 - weather * 0.24), light * (1 - weather * 0.18));
    this.material.opacity = 0.72 + weather * 0.22;
  }
}
