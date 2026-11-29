import { AudioManager } from '../audio/AudioManager';
import { BlockId } from '../content/BlockId';
import {
  FurnaceRecipe,
  getCookingRecipe,
  getFuelSeconds,
} from '../content/recipes/CookingRecipes';
import { ITEMS, ItemStack, createStack } from '../items/Item';

export {
  FURNACE_FUELS,
  FURNACE_RECIPES,
  getFuelSeconds,
  getFurnaceRecipe,
} from '../content/recipes/CookingRecipes';
export type { FurnaceRecipe } from '../content/recipes/CookingRecipes';
import type { WeatherEnvironment } from '../rendering/WeatherEnvironment';
import { World } from '../world/World';

export interface FurnaceStateSnapshot {
  x: number;
  y: number;
  z: number;
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnRemaining: number;
  burnTotal: number;
  smeltProgress: number;
}

/** Persistent placed-furnace state and loaded-area processing simulation. */
export class FurnaceManager {
  private readonly states = new Map<string, FurnaceStateSnapshot>();
  private burnSoundTimer = 0;

  constructor(
    private readonly world: World,
    private readonly audio: AudioManager,
    private readonly weather: WeatherEnvironment,
    snapshots: FurnaceStateSnapshot[] | undefined,
    private readonly dropItem: (x: number, y: number, z: number, stack: ItemStack) => void,
    private readonly enabled = true
  ) {
    for (const snapshot of snapshots ?? []) {
      this.states.set(this.key(snapshot.x, snapshot.y, snapshot.z), this.cloneState(snapshot));
    }
  }

  public update(dt: number): void {
    // Disabled furnaces and campfires keep their exact saved fuel/progress state dormant.
    if (!this.enabled) return;
    let anyBurning = false;
    for (const [key, state] of this.states) {
      if (!this.world.isPositionLoaded(state.x, state.z)) continue;
      const block = this.world.getBlock(state.x, state.y, state.z);
      const campfire = block === BlockId.Campfire || block === BlockId.LitCampfire;
      if (block !== BlockId.Furnace && block !== BlockId.LitFurnace && !campfire) {
        this.states.delete(key);
        continue;
      }
      const rainExtinguished = campfire && this.isExposedToRain(state);
      if (block === BlockId.LitCampfire && rainExtinguished) {
        state.burnRemaining = 0;
        state.burnTotal = 0;
      }

      const recipe = this.getRecipe(state, state.input);
      const canSmelt = recipe !== null && this.canAcceptOutput(state, recipe);
      if (state.burnRemaining <= 0 && (canSmelt || campfire) && !rainExtinguished) {
        const fuelSeconds = getFuelSeconds(state.fuel);
        if (fuelSeconds > 0 && state.fuel) {
          state.fuel.count--;
          if (state.fuel.count <= 0) state.fuel = null;
          state.burnRemaining = fuelSeconds;
          state.burnTotal = fuelSeconds;
          this.audio.playFurnaceIgnite();
        }
      }

      if (state.burnRemaining > 0) {
        anyBurning = true;
        state.burnRemaining = Math.max(0, state.burnRemaining - dt);
        if (canSmelt && recipe) {
          state.smeltProgress += dt;
          if (state.smeltProgress >= recipe.seconds) this.completeSmelt(state, recipe);
        } else if (!recipe) {
          state.smeltProgress = 0;
        }
      }

      const shouldBeLit = state.burnRemaining > 0;
      const litBlock = campfire ? BlockId.LitCampfire : BlockId.LitFurnace;
      const unlitBlock = campfire ? BlockId.Campfire : BlockId.Furnace;
      if (shouldBeLit && block !== litBlock) {
        this.world.setBlock(state.x, state.y, state.z, litBlock);
      } else if (!shouldBeLit && block !== unlitBlock) {
        this.world.setBlock(state.x, state.y, state.z, unlitBlock);
      }
    }

    this.burnSoundTimer -= dt;
    if (anyBurning && this.burnSoundTimer <= 0) {
      this.burnSoundTimer = 2.2;
      this.audio.playFurnaceBurn();
    }
  }

  public isCampfire(state: FurnaceStateSnapshot): boolean {
    const block = this.world.getBlock(state.x, state.y, state.z);
    return block === BlockId.Campfire || block === BlockId.LitCampfire;
  }

  public getRecipe(state: FurnaceStateSnapshot, stack: ItemStack | null): FurnaceRecipe | null {
    if (!this.enabled) return null;
    return getCookingRecipe(stack, this.isCampfire(state));
  }

  public getOrCreate(x: number, y: number, z: number): FurnaceStateSnapshot | null {
    if (!this.enabled) return null;
    const coords = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) };
    const key = this.key(coords.x, coords.y, coords.z);
    let state = this.states.get(key);
    if (!state) {
      state = {
        ...coords,
        input: null,
        fuel: null,
        output: null,
        burnRemaining: 0,
        burnTotal: 0,
        smeltProgress: 0,
      };
      this.states.set(key, state);
    }
    return state;
  }

  public breakAt(x: number, y: number, z: number): void {
    // Do not spill or discard saved machine contents when this world disables smelting.
    if (!this.enabled) return;
    const key = this.key(x, y, z);
    const state = this.states.get(key);
    if (!state) return;
    for (const stack of [state.input, state.fuel, state.output]) {
      if (stack && stack.count > 0) this.dropItem(state.x + 0.5, state.y + 0.5, state.z + 0.5, { ...stack });
    }
    this.states.delete(key);
  }

  public snapshot(): FurnaceStateSnapshot[] {
    return [...this.states.values()].map((state) => this.cloneState(state));
  }

  private isExposedToRain(state: FurnaceStateSnapshot): boolean {
    if (this.weather.intensity < 0.12) return false;
    return ((this.world.getPackedLight(state.x, state.y + 1, state.z) >> 4) & 0xf) >= 14;
  }

  private completeSmelt(state: FurnaceStateSnapshot, recipe: FurnaceRecipe): void {
    if (!state.input) return;
    state.input.count--;
    if (state.input.count <= 0) state.input = null;
    if (state.output) state.output.count += recipe.count;
    else state.output = createStack(recipe.output, recipe.count);
    state.smeltProgress = 0;
    this.audio.playFurnaceComplete();
  }

  private canAcceptOutput(state: FurnaceStateSnapshot, recipe: FurnaceRecipe): boolean {
    if (!state.output) return true;
    return state.output.id === recipe.output &&
      state.output.count + recipe.count <= ITEMS[recipe.output].maxStack;
  }

  private cloneState(state: FurnaceStateSnapshot): FurnaceStateSnapshot {
    return {
      ...state,
      input: state.input ? { ...state.input } : null,
      fuel: state.fuel ? { ...state.fuel } : null,
      output: state.output ? { ...state.output } : null,
    };
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
  }
}
