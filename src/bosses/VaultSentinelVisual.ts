import * as THREE from 'three';

/** Which vault-encounter archetype a constructed sentinel embodies. */
export type SentinelVariantId = 'sentinel' | 'skirmisher';

export interface VaultSentinelVisual {
  root: THREE.Group;
  body: THREE.Group;
  bodyMaterial: THREE.MeshBasicMaterial;
  eyeMaterial: THREE.MeshBasicMaterial;
  /** Base (unhurt) colors so hurt flashes restore the variant's own palette. */
  baseBodyColor: number;
  baseEyeColor: number;
  legs: THREE.Mesh[];
  /** Every material this instance owns; disposed with the visual. */
  ownedMaterials: THREE.MeshBasicMaterial[];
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

interface VariantPalette {
  readonly body: number;
  readonly head: number;
  readonly legs: number;
  readonly plates: number;
  readonly eyes: number;
  readonly scale: number;
}

/** Stone-and-amethyst tank (default) vs a lean teal speed variant. */
const PALETTES: Record<SentinelVariantId, VariantPalette> = {
  sentinel: {
    body: 0x4a4550,
    head: 0x565060,
    legs: 0x3a3640,
    plates: 0xb45de8,
    eyes: 0xe9d5ff,
    scale: 1,
  },
  skirmisher: {
    body: 0x3a4a48,
    head: 0x445552,
    legs: 0x2f3a38,
    plates: 0x3ecfb2,
    eyes: 0xd5fff4,
    scale: 0.78,
  },
};

/**
 * Bulky vault construct: dark stone slabs, spine plates, and glowing eyes.
 * Materials are per-instance so each variant keeps its own palette (and hurt
 * flashes never bleed between variants). Construction stays out of the
 * behavior lifecycle (same split as the other dedicated species).
 */
export function createVaultSentinelVisual(
  variant: SentinelVariantId = 'sentinel'
): VaultSentinelVisual {
  const palette = PALETTES[variant];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(palette.scale);

  const ownedMaterials: THREE.MeshBasicMaterial[] = [];
  const material = (color: number): THREE.MeshBasicMaterial => {
    const instance = new THREE.MeshBasicMaterial({ color });
    ownedMaterials.push(instance);
    return instance;
  };

  const bodyMaterial = material(palette.body);
  const torso = new THREE.Mesh(BODY_GEOMETRY, bodyMaterial);
  torso.position.y = 0.95;
  body.add(torso);

  const head = new THREE.Mesh(HEAD_GEOMETRY, material(palette.head));
  head.position.set(0, 1.32, 0.52);
  body.add(head);

  const eyeMaterial = material(palette.eyes);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(EYE_GEOMETRY, eyeMaterial);
    eye.position.set(side * 0.16, 1.36, 0.81);
    body.add(eye);
  }

  const plateMaterial = material(palette.plates);
  for (const zOffset of [-0.24, 0.06, 0.36]) {
    const plate = new THREE.Mesh(PLATE_GEOMETRY, plateMaterial);
    plate.position.set(0, 1.36, zOffset);
    plate.scale.set(0.8, 1.2, 0.8);
    body.add(plate);
  }

  const legMaterial = material(palette.legs);
  const legs: VaultSentinelVisual['legs'] = [];
  for (const side of [-1, 1]) {
    for (const zOffset of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(LEG_GEOMETRY, legMaterial);
      leg.position.set(side * 0.4, 0.25, zOffset);
      body.add(leg);
      legs.push(leg);
    }
  }

  return {
    root,
    body,
    bodyMaterial,
    eyeMaterial,
    baseBodyColor: palette.body,
    baseEyeColor: palette.eyes,
    legs,
    ownedMaterials,
  };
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
  visual.eyeMaterial.color.setHex(state.hurt ? 0xffffff : visual.baseEyeColor);
  visual.bodyMaterial.color.setHex(state.hurt ? 0xffffff : visual.baseBodyColor);
  visual.root.position.copy(state.position);
}

export function disposeVaultSentinelVisual(visual: VaultSentinelVisual): void {
  for (const material of visual.ownedMaterials) material.dispose();
}
