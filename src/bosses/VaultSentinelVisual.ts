import * as THREE from 'three';

export interface VaultSentinelVisual {
  root: THREE.Group;
  body: THREE.Group;
  bodyMaterial: THREE.MeshBasicMaterial;
  eyeMaterial: THREE.MeshBasicMaterial;
  legs: THREE.Mesh[];
}

interface SentinelAnimationState {
  age: number;
  hurt: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  facing: number;
}

const BODY_GEOMETRY = new THREE.BoxGeometry(1.1, 0.72, 0.84);
const HEAD_GEOMETRY = new THREE.BoxGeometry(0.6, 0.5, 0.56);
const LEG_GEOMETRY = new THREE.BoxGeometry(0.24, 0.5, 0.24);
const PLATE_GEOMETRY = new THREE.OctahedronGeometry(0.16, 0);
const EYE_GEOMETRY = new THREE.BoxGeometry(0.1, 0.09, 0.05);

const HEAD_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x565060 });
const LEG_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x3a3640 });
const PLATE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xb45de8 });

/**
 * Bulky vault construct: dark stone slabs, amethyst spine plates, and glowing
 * eyes. Construction stays out of the behavior lifecycle (same split as the
 * other dedicated species).
 */
export function createVaultSentinelVisual(): VaultSentinelVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x4a4550 });
  const torso = new THREE.Mesh(BODY_GEOMETRY, bodyMaterial);
  torso.position.y = 0.95;
  body.add(torso);

  const head = new THREE.Mesh(HEAD_GEOMETRY, HEAD_MATERIAL);
  head.position.set(0, 1.32, 0.52);
  body.add(head);

  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xe9d5ff });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(EYE_GEOMETRY, eyeMaterial);
    eye.position.set(side * 0.16, 1.36, 0.81);
    body.add(eye);
  }

  for (const zOffset of [-0.24, 0.06, 0.36]) {
    const plate = new THREE.Mesh(PLATE_GEOMETRY, PLATE_MATERIAL);
    plate.position.set(0, 1.36, zOffset);
    plate.scale.set(0.8, 1.2, 0.8);
    body.add(plate);
  }

  const legs: VaultSentinelVisual['legs'] = [];
  for (const side of [-1, 1]) {
    for (const zOffset of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(LEG_GEOMETRY, LEG_MATERIAL);
      leg.position.set(side * 0.4, 0.25, zOffset);
      body.add(leg);
      legs.push(leg);
    }
  }

  return { root, body, bodyMaterial, eyeMaterial, legs };
}

export function updateVaultSentinelVisual(
  visual: VaultSentinelVisual,
  state: SentinelAnimationState
): void {
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  visual.root.rotation.y = speed > 0.08
    ? Math.atan2(state.velocity.x, state.velocity.z)
    : state.facing;

  const gait = Math.sin(state.age * (speed > 0.2 ? 7 : 1.8));
  visual.body.position.y = Math.abs(gait) * Math.min(0.05, speed * 0.04);
  visual.body.rotation.z = gait * Math.min(0.05, speed * 0.03);
  for (let index = 0; index < visual.legs.length; index++) {
    visual.legs[index].rotation.x = (index % 2 === 0 ? gait : -gait) * Math.min(0.5, speed * 0.3);
  }
  visual.eyeMaterial.color.setHex(state.hurt ? 0xffffff : 0xe9d5ff);
  visual.bodyMaterial.color.setHex(state.hurt ? 0xffffff : 0x4a4550);
  visual.root.position.copy(state.position);
}

export function disposeVaultSentinelVisual(visual: VaultSentinelVisual): void {
  visual.bodyMaterial.dispose();
  visual.eyeMaterial.dispose();
}
