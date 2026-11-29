import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ItemId, createStack } from '../../src/items/Item';
import { DroppedItemManager } from '../../src/rendering/DroppedItems';
import type { TextureAtlas } from '../../src/rendering/TextureAtlas';

describe('optional loot drops', () => {
  it('blocks loot sources but preserves player, activity, recovery, and container drops', () => {
    const scene = new THREE.Scene();
    const manager = new DroppedItemManager(
      scene,
      { texture: new THREE.Texture() } as unknown as TextureAtlas,
      undefined,
      false
    );
    vi.spyOn(manager, 'createVisualMesh').mockImplementation(() => new THREE.Mesh());
    const stack = createStack(ItemId.Dirt);

    expect(manager.spawnDrop(0, 0, 0, stack, undefined, 0.35, 'loot')).toBe(false);
    expect(scene.children).toHaveLength(0);

    for (const source of ['player', 'activity', 'recovery', 'contents'] as const) {
      expect(manager.spawnDrop(0, 0, 0, stack, undefined, 0.35, source)).toBe(true);
    }
    expect(scene.children).toHaveLength(4);
  });

  it('keeps loot drops enabled for existing callers and full-featured worlds', () => {
    const scene = new THREE.Scene();
    const manager = new DroppedItemManager(
      scene,
      { texture: new THREE.Texture() } as unknown as TextureAtlas
    );
    vi.spyOn(manager, 'createVisualMesh').mockImplementation(() => new THREE.Mesh());

    expect(manager.spawnDrop(0, 0, 0, createStack(ItemId.Dirt))).toBe(true);
    expect(scene.children).toHaveLength(1);
  });
});
