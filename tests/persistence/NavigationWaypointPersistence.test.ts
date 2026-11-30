import { beforeEach, describe, expect, it } from 'vitest';
import { SAVE_VERSION, WorldPersistence } from '../../src/persistence/WorldPersistence';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  public get length(): number { return this.values.size; }
  public clear(): void { this.values.clear(); }
  public getItem(key: string): string | null { return this.values.get(key) ?? null; }
  public key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  public removeItem(key: string): void { this.values.delete(key); }
  public setItem(key: string, value: string): void { this.values.set(key, value); }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
  });
});

function seedSave(waypoint: unknown): void {
  localStorage.setItem('caveria:world:v1:test', JSON.stringify({
    version: SAVE_VERSION,
    seed: 'test',
    waypoint,
  }));
}

describe('waypoint persistence sanitization', () => {
  it('restores a valid waypoint triple', () => {
    seedSave([12.5, 48, -300.25]);

    const save = new WorldPersistence('test').load();

    expect(save?.waypoint).toEqual([12.5, 48, -300.25]);
  });

  it('drops malformed waypoints instead of failing the load', () => {
    seedSave([12, 'bad']);
    expect(new WorldPersistence('test').load()?.waypoint).toBeNull();

    seedSave([1, 2, 3, 4]);
    expect(new WorldPersistence('test').load()?.waypoint).toBeNull();

    seedSave('spawn');
    expect(new WorldPersistence('test').load()?.waypoint).toBeNull();
  });

  it('defaults to null for saves that predate the waypoint field', () => {
    localStorage.setItem('caveria:world:v1:test', JSON.stringify({
      version: SAVE_VERSION,
      seed: 'test',
    }));

    expect(new WorldPersistence('test').load()?.waypoint).toBeNull();
  });

  it('clamps absurd coordinates to the supported world bounds', () => {
    seedSave([9e9, -9e9, 9e9]);

    const waypoint = new WorldPersistence('test').load()?.waypoint;
    expect(waypoint?.[0]).toBe(1_000_000);
    expect(waypoint?.[2]).toBe(1_000_000);
    expect(waypoint?.[1]).toBeGreaterThanOrEqual(-64);
  });
});
