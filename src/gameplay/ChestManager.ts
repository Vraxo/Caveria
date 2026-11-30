import { BlockId } from '../content/BlockId';
import { ItemStack } from '../items/Item';
import { World } from '../world/World';

export const CHEST_SLOT_COUNT = 27;

export interface ChestStateSnapshot {
  x: number;
  y: number;
  z: number;
  slots: Array<ItemStack | null>;
}

/**
 * Optional, dynamically loaded structure-cache behavior. Structural typing keeps `ChestManager`
 * free of any import from the `Structures` feature, so disabled worlds never pull it in.
 */
export interface StructureLootProvider {
  /** True when the position is a deterministic structure cache, not a player-placed chest. */
  isStructureChest(x: number, y: number, z: number): boolean;
  /** One-time contents for an unopened cache; deterministic for `(seed, position)`. */
  rollStructureLoot(x: number, y: number, z: number): ItemStack[];
}

/** Persistent 27-slot inventories owned by placed chest blocks. */
export class ChestManager {
  private readonly states = new Map<string, ChestStateSnapshot>();
  private structureLoot: StructureLootProvider | null = null;

  constructor(
    private readonly world: World,
    snapshots: ChestStateSnapshot[] | undefined,
    private readonly dropItem: (x: number, y: number, z: number, stack: ItemStack) => void,
    private readonly enabled = true
  ) {
    for (const snapshot of snapshots ?? []) {
      const state = this.cloneState(snapshot);
      this.states.set(this.key(state.x, state.y, state.z), state);
    }
  }

  /**
   * Attaches structure-cache behavior after the `structures` module has been dynamically
   * imported. Without it, every chest behaves like a player-placed chest.
   */
  public setStructureLoot(provider: StructureLootProvider | null): void {
    this.structureLoot = provider;
  }

  public getOrCreate(x: number, y: number, z: number): ChestStateSnapshot | null {
    if (!this.enabled) return null;
    const coords = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
    if (this.world.getBlock(coords.x, coords.y, coords.z) !== BlockId.Chest) return null;
    const key = this.key(coords.x, coords.y, coords.z);
    let state = this.states.get(key);
    if (!state) {
      state = { ...coords, slots: new Array<ItemStack | null>(CHEST_SLOT_COUNT).fill(null) };
      // Materializes one-time cache contents; a no-op for player-placed chests.
      this.fillStructureLoot(state);
      this.states.set(key, state);
    }
    return state;
  }

  public breakAt(x: number, y: number, z: number): void {
    // Leave saved contents dormant while storage is disabled for this world.
    if (!this.enabled) return;
    const key = this.key(x, y, z);
    const structureChest = this.structureLoot?.isStructureChest(x, y, z) ?? false;
    let state = this.states.get(key);
    if (!state) {
      // Breaking an unopened cache still yields its contents while structures are enabled.
      if (!structureChest) return;
      state = {
        x: Math.floor(x),
        y: Math.floor(y),
        z: Math.floor(z),
        slots: new Array<ItemStack | null>(CHEST_SLOT_COUNT).fill(null),
      };
      this.fillStructureLoot(state);
      this.states.set(key, state);
    }

    for (const stack of state.slots) {
      if (stack && stack.count > 0) {
        this.dropItem(state.x + 0.5, state.y + 0.55, state.z + 0.5, { ...stack });
      }
    }

    if (structureChest) {
      // Keep an empty snapshot as the "already looted" marker so a chest replaced at the same
      // position cannot re-roll the cache. It persists as inert state while structures are off.
      for (let i = 0; i < state.slots.length; i++) state.slots[i] = null;
    } else {
      this.states.delete(key);
    }
  }

  public snapshots(): ChestStateSnapshot[] {
    return [...this.states.values()].map((state) => this.cloneState(state));
  }

  private fillStructureLoot(state: ChestStateSnapshot): void {
    if (!this.structureLoot) return;
    if (!this.structureLoot.isStructureChest(state.x, state.y, state.z)) return;
    const stacks = this.structureLoot.rollStructureLoot(state.x, state.y, state.z);
    for (let i = 0; i < stacks.length && i < state.slots.length; i++) {
      state.slots[i] = stacks[i];
    }
  }

  private cloneState(state: ChestStateSnapshot): ChestStateSnapshot {
    return {
      x: Math.floor(state.x),
      y: Math.floor(state.y),
      z: Math.floor(state.z),
      slots: Array.from({ length: CHEST_SLOT_COUNT }, (_, index) => {
        const stack = state.slots[index];
        return stack ? { ...stack } : null;
      }),
    };
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
  }
}
