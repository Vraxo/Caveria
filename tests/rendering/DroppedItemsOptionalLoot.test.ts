import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ItemId, createStack } from '../../src/items/Item';
import type { Inventory } from '../../src/items/Inventory';
import { DroppedItemManager } from '../../src/rendering/DroppedItems';
import type { TextureAtlas } from '../../src/rendering/TextureAtlas';
import type { World } from '../../src/world/World';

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

  it('skips empty-list update work before reading the player position', () => {
    const manager = new DroppedItemManager(
      new THREE.Scene(),
      { texture: new THREE.Texture() } as unknown as TextureAtlas
    );
    const unusedPosition = Object.defineProperties({}, {
      x: { get: () => { throw new Error('empty manager should not read position'); } },
      y: { get: () => { throw new Error('empty manager should not read position'); } },
      z: { get: () => { throw new Error('empty manager should not read position'); } },
    }) as THREE.Vector3;

    expect(() => manager.update(
      0.016,
      {} as World,
      unusedPosition,
      {} as Inventory
    )).not.toThrow();
  });
});
