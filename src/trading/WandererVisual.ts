import * as THREE from 'three';

export interface WandererVisual {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Mesh;
  headMaterial: THREE.MeshBasicMaterial;
  legs: THREE.Mesh[];
}

interface WandererAnimationState {
  age: number;
  hurt: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  facing: number;
}

const TORSO_GEOMETRY = new THREE.BoxGeometry(0.44, 0.5, 0.26);
const HEAD_GEOMETRY = new THREE.BoxGeometry(0.34, 0.32, 0.32);
const LEG_GEOMETRY = new THREE.BoxGeometry(0.15, 0.42, 0.15);
const PACK_GEOMETRY = new THREE.BoxGeometry(0.3, 0.3, 0.14);
const EYE_GEOMETRY = new THREE.BoxGeometry(0.05, 0.06, 0.03);

const TORSO_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x5d6b7a });
const PACK_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x7a6248 });
const LEG_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x3f4750 });
const EYE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0x20242b });

/**
 * Procedural traveler: hood-less humanoid with tunic, pack, and blinking
 * hurt tint. Kept separate from behavior so construction stays out of the
 * species lifecycle (same split as the other dedicated species).
 */
export function createWandererVisual(): WandererVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(TORSO_GEOMETRY, TORSO_MATERIAL);
  torso.position.y = 0.66;
  body.add(torso);

  const pack = new THREE.Mesh(PACK_GEOMETRY, PACK_MATERIAL);
  pack.position.set(0, 0.68, -0.2);
  body.add(pack);

  const headMaterial = new THREE.MeshBasicMaterial({ color: 0xc9a887 });
  const head = new THREE.Mesh(HEAD_GEOMETRY, headMaterial);
  head.position.y = 1.08;
  body.add(head);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(EYE_GEOMETRY, EYE_MATERIAL);
    eye.position.set(side * 0.08, 1.1, 0.17);
    body.add(eye);
  }

  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(LEG_GEOMETRY, LEG_MATERIAL);
    leg.position.set(side * 0.11, 0.21, 0);
    body.add(leg);
    legs.push(leg);
  }

  return { root, body, head, headMaterial, legs };
}

export function updateWandererVisual(
  visual: WandererVisual,
  state: WandererAnimationState
): void {
  const speed = Math.hypot(state.velocity.x, state.velocity.z);
  visual.root.rotation.y = speed > 0.08
    ? Math.atan2(state.velocity.x, state.velocity.z)
    : state.facing;

  const gait = Math.sin(state.age * (speed > 0.2 ? 9 : 2.2));
  visual.body.position.y = Math.abs(gait) * Math.min(0.03, speed * 0.05);
  visual.legs[0].rotation.x = gait * Math.min(0.5, speed * 0.35);
  visual.legs[1].rotation.x = -visual.legs[0].rotation.x;
  visual.headMaterial.color.setHex(state.hurt ? 0xffffff : 0xc9a887);
  visual.root.position.copy(state.position);
}

export function disposeWandererVisual(visual: WandererVisual): void {
  visual.headMaterial.dispose();
}
