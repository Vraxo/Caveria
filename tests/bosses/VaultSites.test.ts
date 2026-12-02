import { describe, expect, it } from 'vitest';
import { rollMobLoot, MOB_LOOT_TABLES } from '../../src/content/loot/MobLoot';
import { MOB_DEFINITIONS, VAULT_SENTINEL_ID } from '../../src/content/mobs/MobDefinitions';
import { ITEMS, ItemId } from '../../src/items/Item';
import { StructurePlacer } from '../../src/Structures/StructurePlacer';
import { findNearestVaultSite } from '../../src/bosses/VaultSites';
import {
  rollGarrison,
  sanitizeSentinelVariant,
  SENTINEL_VARIANTS,
} from '../../src/bosses/VaultSentinelSpecies';

/** Flat dry ground so vault rolls depend only on the seed. */
const FLAT_GROUND = 60;

function makePlacer(seed: number): StructurePlacer {
  return new StructurePlacer(seed, () => FLAT_GROUND);
}

function findCell(
  placer: StructurePlacer,
  wantsVault: boolean,
  range = 14
): { cellX: number; cellZ: number } | null {
  for (let cellZ = -range; cellZ <= range; cellZ++) {
    for (let cellX = -range; cellX <= range; cellX++) {
      const site = placer.vaultSite(cellX, cellZ);
      if ((site !== null) === wantsVault) return { cellX, cellZ };
    }
  }
  return null;
}

describe('vault sites', () => {
  it('returns null without a structure placer (structures mechanic off)', () => {
    expect(findNearestVaultSite(null, 0, 60, 0, 48)).toBeNull();
    expect(findNearestVaultSite(makePlacer(1), 0, 60, 0, 0)).toBeNull();
  });

  it('anchors to a nearby vault interior center', () => {
    const placer = makePlacer(4321);
    const cell = findCell(placer, true);
    expect(cell).not.toBeNull();
    const site = placer.vaultSite(cell!.cellX, cell!.cellZ);
    expect(site).not.toBeNull();

    const found = findNearestVaultSite(placer, site!.x, site!.y, site!.z, 48);
    expect(found).toEqual(site);
  });

  it('stays null when the nearest vault is out of reach', () => {
    const placer = makePlacer(4321);
    const cell = findCell(placer, true);
    const site = placer.vaultSite(cell!.cellX, cell!.cellZ)!;
    // Far away on the surface: out of the 3D search radius.
    expect(findNearestVaultSite(placer, site.x + 400, 90, site.z + 400, 60)).toBeNull();
    // Close to the vault: found.
    expect(findNearestVaultSite(placer, site.x + 10, 70, site.z + 10, 60)).toEqual(site);
  });

  it('places the site inside its cell at the vault floor level', () => {
    const placer = makePlacer(99);
    const cell = findCell(placer, true);
    const site = placer.vaultSite(cell!.cellX, cell!.cellZ)!;
    expect(site.x).toBeGreaterThanOrEqual(cell!.cellX * 256);
    expect(site.x).toBeLessThan((cell!.cellX + 1) * 256);
    expect(site.z).toBeGreaterThanOrEqual(cell!.cellZ * 256);
    expect(site.z).toBeLessThan((cell!.cellZ + 1) * 256);
    expect(site.y).toBeGreaterThanOrEqual(16);
    expect(site.y).toBeLessThanOrEqual(36);
  });
});

describe('vault sentinel content', () => {
  it('defines a tanky hostile boss bound to its own loot table', () => {
    const definition = MOB_DEFINITIONS[VAULT_SENTINEL_ID];
    expect(definition.tags).toEqual(
      expect.arrayContaining(['hostile', 'underground', 'blocks-sleep'])
    );
    expect(definition.maxHealth).toBeGreaterThanOrEqual(30);
    // A garrison (boss + up to 2 guards) shares the population budget.
    expect(definition.maxPopulation).toBe(4);
    expect(definition.lootTable).toBe('vault-sentinel');
    expect(MOB_LOOT_TABLES['vault-sentinel']).toBeDefined();
  });

  it('pays out a premium loot tier other mobs do not share', () => {
    const table = MOB_LOOT_TABLES['vault-sentinel'];
    const sharedElsewhere = new Set(
      Object.entries(MOB_LOOT_TABLES)
        .filter(([id]) => id !== 'vault-sentinel')
        .flatMap(([, entries]) => entries.map((entry) => entry.item))
    );
    // Guaranteed gold is exclusive to the boss tier.
    const gold = table.find((entry) => entry.item === ItemId.GoldIngot);
    expect(gold?.chance).toBe(1);
    expect(gold?.minimum).toBeGreaterThanOrEqual(2);
    expect(gold && !sharedElsewhere.has(gold.item)).toBe(true);

    // Every entry references a real item with sane counts.
    for (const entry of table) {
      expect(ITEMS[entry.item]).toBeDefined();
      expect(entry.chance).toBeGreaterThan(0);
      expect(entry.minimum).toBeGreaterThanOrEqual(1);
      expect(entry.maximum).toBeGreaterThanOrEqual(entry.minimum);
    }

    // With chance-1.0 rolls the table always yields something.
    const guaranteed = rollMobLoot('vault-sentinel', () => 0);
    expect(guaranteed.length).toBeGreaterThanOrEqual(1);
    expect(guaranteed[0].id).toBe(ItemId.GoldIngot);
  });
});

describe('vault garrison variants', () => {
  it('keeps the sentinel profile identical to the shipped boss and differentiates the skirmisher', () => {
    expect(SENTINEL_VARIANTS.sentinel).toEqual({
      maxHealth: 40,
      attackDamage: 6,
      attackCooldownSeconds: 1.4,
      attackDistance: 1.6,
      wanderSpeed: 0.55,
      pursuitSpeed: 1.9,
      closePursuitSpeed: 1.35,
    });
    expect(SENTINEL_VARIANTS.sentinel.maxHealth)
      .toBe(MOB_DEFINITIONS[VAULT_SENTINEL_ID].maxHealth);

    const skirmisher = SENTINEL_VARIANTS.skirmisher;
    expect(skirmisher.maxHealth).toBeLessThan(SENTINEL_VARIANTS.sentinel.maxHealth);
    expect(skirmisher.attackDamage).toBeLessThan(SENTINEL_VARIANTS.sentinel.attackDamage);
    expect(skirmisher.attackCooldownSeconds)
      .toBeLessThan(SENTINEL_VARIANTS.sentinel.attackCooldownSeconds);
    expect(skirmisher.pursuitSpeed).toBeGreaterThan(SENTINEL_VARIANTS.sentinel.pursuitSpeed);
    expect(skirmisher.wanderSpeed).toBeGreaterThan(SENTINEL_VARIANTS.sentinel.wanderSpeed);
  });

  it('rolls boss and guard composition across the full range', () => {
    // random() -> 0 rolls a sentinel boss; guard roll 0 -> no guards.
    expect(rollGarrison(() => 0)).toEqual({ boss: 'sentinel', guards: 0 });
    // random() -> 0.99 rolls a skirmisher boss and two guards.
    expect(rollGarrison(() => 0.99)).toEqual({ boss: 'skirmisher', guards: 2 });
    // Guard roll 0.5 -> exactly one guard.
    expect(rollGarrison((() => {
      let call = 0;
      return () => (call++ === 0 ? 0.5 : 0.5);
    })())).toEqual({ boss: 'sentinel', guards: 1 });
    // Guard roll 0.9 -> two guards.
    expect(rollGarrison((() => {
      let call = 0;
      return () => (call++ === 0 ? 0.1 : 0.9);
    })())).toEqual({ boss: 'sentinel', guards: 2 });

    // Sweep: outputs stay in range across many rolls.
    for (let i = 0; i < 50; i++) {
      const garrison = rollGarrison();
      expect(['sentinel', 'skirmisher']).toContain(garrison.boss);
      expect(garrison.guards).toBeGreaterThanOrEqual(0);
      expect(garrison.guards).toBeLessThanOrEqual(2);
    }
  });

  it('sanitizes saved variants back to a known archetype', () => {
    expect(sanitizeSentinelVariant('skirmisher')).toBe('skirmisher');
    expect(sanitizeSentinelVariant('sentinel')).toBe('sentinel');
    expect(sanitizeSentinelVariant('boss')).toBe('sentinel');
    expect(sanitizeSentinelVariant(undefined)).toBe('sentinel');
    expect(sanitizeSentinelVariant(7)).toBe('sentinel');
  });
});
