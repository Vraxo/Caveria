import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobTexturePack, loadMobTextureOverrides, makeMobSurface } from '../../src/rendering/textures/MobTexturePacks';
import { createChickenVisual, updateChickenVisual } from '../../src/entities/ChickenVisual';

afterEach(() => vi.unstubAllGlobals());

describe('mob texture packs', () => {
  it('provides deterministic distinct surfaces for both built-in pack styles', () => {
    const a = makeMobSurface('chicken', 'default');
    const b = makeMobSurface('chicken', 'ocd');
    expect(a.image.data).not.toEqual(b.image.data);
    expect(a.image.data).toEqual(makeMobSurface('chicken', 'default').image.data);
    expect(a.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(a.magFilter).toBe(THREE.NearestFilter);
  });

  it('restyles existing body materials without breaking the animated palette', () => {
    const pack = new MobTexturePack();
    const visual = createChickenVisual();
    pack.apply('chicken', visual);
    const old = visual.material.map!;
    const dispose = vi.spyOn(old, 'dispose');
    const release = pack.setPack('ocd', new Map());
    pack.apply('chicken', visual);
    expect(visual.material.map).not.toBe(old);
    updateChickenVisual(visual, { age: 0, hurt: true, position: new THREE.Vector3(), velocity: new THREE.Vector3() });
    expect(visual.material.color.getHex()).toBe(0xff9b9b);
    release();
    expect(dispose).toHaveBeenCalledOnce();
    pack.restore(visual);
    expect(visual.material.map).toBeNull();
  });

  it('validates manifest IDs and tolerates missing or invalid packs', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ mobs: ['chicken', '../bad', 'chicken', 'sheep'] }) })));
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        requests.push(url);
        queueMicrotask(() => url.includes('sheep') ? this.onerror?.() : this.onload?.());
      }
    });
    const overrides = await loadMobTextureOverrides('custom');
    expect(requests).toEqual(['texture-packs/custom/mobs/chicken.png', 'texture-packs/custom/mobs/sheep.png']);
    expect([...overrides.keys()]).toEqual(['chicken']);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    expect((await loadMobTextureOverrides('custom')).size).toBe(0);
  });
});
