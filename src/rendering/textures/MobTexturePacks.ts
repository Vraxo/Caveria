import * as THREE from 'three';
import { packFolderUrl } from './TexturePacks';

/** Optional pack manifest: { "mobs": ["chicken", "sheep"] }. */
export async function loadMobTextureOverrides(packId: string): Promise<Map<string, THREE.Texture>> {
  const result = new Map<string, THREE.Texture>();
  try {
    const response = await fetch(`${packFolderUrl(packId)}mobs.json`);
    if (!response.ok) return result;
    const manifest: unknown = await response.json();
    const ids = (manifest as { mobs?: unknown })?.mobs;
    if (!Array.isArray(ids)) return result;
    const valid = [...new Set(ids.filter((id): id is string =>
      typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 64))];
    await Promise.all(valid.map(async (id) => {
      try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.onerror = () => reject(new Error('Unable to load mob texture'));
          element.src = `${packFolderUrl(packId)}mobs/${id}.png`;
        });
        const texture = new THREE.Texture(image);
        configure(texture);
        result.set(id, texture);
      } catch {
        // A missing species image falls back to the built-in procedural surface.
      }
    }));
  } catch {
    // Old packs have no mob manifest; procedural fallback keeps them compatible.
  }
  return result;
}

function configure(texture: THREE.Texture): void {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
}

/** Monochrome pixel surface modulates the mob's existing palette and hurt animations. */
export function makeMobSurface(species: string, style: 'default' | 'ocd'): THREE.DataTexture {
  const data = new Uint8Array(16 * 16 * 4);
  let seed = 2166136261;
  for (const c of species) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const hash = Math.imul(seed ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263), 1274126177) >>> 0;
    let shade: number;
    if (style === 'ocd') {
      // Broad, crisp planes instead of noisy grain; species shift the layout.
      const seam = (x + (seed & 3)) % 8 === 0 || (y + ((seed >>> 2) & 3)) % 8 === 0;
      shade = seam ? 210 : ((x >> 2) + (y >> 2) + (seed & 1)) % 2 ? 245 : 255;
    } else if (species === 'sheep' || species === 'polar-bear' || species === 'rabbit') {
      shade = hash % 7 === 0 ? 215 : hash % 4 === 0 ? 235 : 255;
    } else if (species === 'snake' || species === 'lizard' || species === 'scorpion') {
      shade = (x + (y >> 1)) % 4 === 0 ? 204 : hash % 5 === 0 ? 228 : 255;
    } else if (species === 'chicken' || species === 'vulture') {
      shade = (x + y * 2 + (seed & 3)) % 7 === 0 ? 214 : hash % 6 === 0 ? 235 : 255;
    } else {
      shade = hash % 9 === 0 ? 205 : hash % 4 === 0 ? 235 : 255;
    }
    const offset = (y * 16 + x) * 4;
    data[offset] = data[offset + 1] = data[offset + 2] = shade;
    data[offset + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, 16, 16, THREE.RGBAFormat);
  configure(texture);
  return texture;
}

const MATERIAL_FIELDS = ['material', 'woolMaterial', 'furMaterial', 'rumpMaterial', 'snoutMaterial', 'shellMaterial', 'bodyMaterial', 'headMaterial'] as const;

function visualMaterials(visual: unknown): Set<THREE.MeshBasicMaterial> {
  const materials = new Set<THREE.MeshBasicMaterial>();
  if (!visual || typeof visual !== 'object') return materials;
  const record = visual as Record<string, unknown>;
  for (const field of MATERIAL_FIELDS) {
    const material = record[field];
    if (material instanceof THREE.MeshBasicMaterial) materials.add(material);
  }
  // Also texture major shared body parts, while leaving tiny eyes and details crisp.
  if (record.root instanceof THREE.Object3D) record.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.geometry instanceof THREE.BufferGeometry)) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const box = object.geometry.boundingBox;
    if (!box) return;
    const volume = (box.max.x - box.min.x) * (box.max.y - box.min.y) * (box.max.z - box.min.z);
    if (volume < 0.006) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshBasicMaterial) materials.add(material);
    }
  });
  return materials;
}

/** Owns active pack textures; mob materials remain owned by their visual implementations. */
export class MobTexturePack {
  private packId = 'default';
  private textures = new Map<string, THREE.Texture>();
  private readonly originalMaps = new WeakMap<THREE.MeshBasicMaterial, THREE.Texture | null>();

  /** Install loaded overrides; returned cleanup must run after existing mobs are refreshed. */
  setPack(packId: string, overrides: Map<string, THREE.Texture>): () => void {
    const old = this.textures;
    this.packId = packId;
    this.textures = overrides;
    return () => { for (const texture of old.values()) texture.dispose(); };
  }

  apply(species: string, visual: unknown): void {
    const materials = visualMaterials(visual);
    if (!materials.size) return;
    let texture = this.textures.get(species);
    if (!texture) {
      texture = makeMobSurface(species, this.packId === 'ocd' ? 'ocd' : 'default');
      this.textures.set(species, texture);
    }
    for (const material of materials) {
      if (!this.originalMaps.has(material)) this.originalMaps.set(material, material.map);
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
    }
  }

  /** Restore original maps before releasing textures if the owner tears down. */
  restore(visual: unknown): void {
    for (const material of visualMaterials(visual)) {
      if (this.originalMaps.has(material)) {
        material.map = this.originalMaps.get(material) ?? null;
        material.needsUpdate = true;
        this.originalMaps.delete(material);
      }
    }
  }
}
