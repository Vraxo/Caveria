import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerVitals } from '../../src/player/PlayerVitals';

function makeElement() {
  const classes = new Set<string>();
  const listeners = new Map<string, () => void>();
  const children: unknown[] = [];
  return {
    textContent: '',
    className: '',
    children,
    listeners,
    classList: {
      add: (...names: string[]) => names.forEach((name) => classes.add(name)),
      remove: (...names: string[]) => names.forEach((name) => classes.delete(name)),
      contains: (name: string) => classes.has(name),
      toggle: (name: string, force?: boolean) => {
        const enabled = force ?? !classes.has(name);
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      },
    },
    replaceChildren: () => children.splice(0),
    append: (element: unknown) => children.push(element),
    addEventListener: (name: string, listener: () => void) => listeners.set(name, listener),
  };
}

function installDocumentMock() {
  const elements = new Map<string, ReturnType<typeof makeElement>>();
  vi.stubGlobal('document', {
    getElementById: (id: string) => {
      let element = elements.get(id);
      if (!element) {
        element = makeElement();
        elements.set(id, element);
      }
      return element;
    },
    createElement: () => makeElement(),
  });
  return elements;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlayerVitals optional hunger mechanics', () => {
  it('keeps health regeneration independent while hunger is disabled', () => {
    const elements = installDocumentMock();
    const onRespawn = vi.fn();
    const vitals = new PlayerVitals(vi.fn(), onRespawn, vi.fn(), false);
    vitals.restore(18, 0, 0);

    expect(vitals.canSprint).toBe(true);
    expect(vitals.hungerMechanicsEnabled).toBe(false);
    expect(elements.get('hunger-pips')?.classList.contains('hidden')).toBe(true);

    vitals.addExhaustion(20);
    vitals.addMovementExhaustion(80, true, false);
    expect(vitals.eat(6, 4)).toBe(true);
    expect(vitals.hunger).toBe(0);
    expect(vitals.saturation).toBe(0);

    vitals.update(4, false, false);
    expect(vitals.health).toBe(19);
    expect(vitals.hunger).toBe(0);

    elements.get('respawn-button')?.listeners.get('click')?.();
    expect(vitals.health).toBe(20);
    expect(vitals.hunger).toBe(0);
    expect(vitals.saturation).toBe(0);
    expect(onRespawn).toHaveBeenCalledOnce();
  });

  it('keeps air survival active while hunger is disabled', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn(), false);
    vitals.restore(20, 20, 5);

    for (let tick = 0; tick < 22; tick++) vitals.update(0.5, true, false);

    expect(vitals.health).toBeLessThan(20);
    expect(vitals.hunger).toBe(20);
    expect(vitals.saturation).toBe(5);
  });

  it('preserves hunger drain and starvation behavior by default', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn());
    vitals.restore(2, 0, 0);

    expect(vitals.canSprint).toBe(false);
    expect(vitals.hungerMechanicsEnabled).toBe(true);

    vitals.update(4, false, false);
    expect(vitals.health).toBe(1);
  });
});

describe('PlayerVitals optional air survival', () => {
  it('hides the air HUD and prevents air loss or drowning damage when disabled', () => {
    const elements = installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn(), true, false);
    vitals.restore(20, 20, 5);

    for (let tick = 0; tick < 22; tick++) vitals.update(0.5, true, false);

    expect(vitals.health).toBe(20);
    expect(vitals.hunger).toBe(20);
    expect(vitals.saturation).toBe(5);
    expect(elements.get('air-meter')?.classList.contains('hidden')).toBe(true);
    expect(elements.get('air-meter')?.textContent).toBe('');
  });
});

describe('PlayerVitals optional fall damage', () => {
  it('keeps hard-landing damage enabled by default', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn());
    vitals.applyFallDamage(-18);
    expect(vitals.health).toBe(20);

    vitals.applyFallDamage(-20);
    expect(vitals.health).toBe(19);
  });

  it('scales damage for longer falls', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn());
    vitals.applyFallDamage(-19);
    expect(vitals.health).toBe(20);
    vitals.applyFallDamage(-24);
    expect(vitals.health).toBe(16);
  });

  it('can suppress impact damage without disabling other damage sources', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn(), true, true, false);
    vitals.applyFallDamage(-30);
    expect(vitals.health).toBe(20);

    vitals.damage(1, 'mob');
    expect(vitals.health).toBe(19);
  });
});

describe('PlayerVitals optional combat', () => {
  it('blocks creature damage while keeping environmental damage active', () => {
    installDocumentMock();
    const vitals = new PlayerVitals(vi.fn(), vi.fn(), vi.fn(), true, true, true, false);

    expect(vitals.damage(5, 'mob')).toBe(false);
    expect(vitals.damageNonLethal(5, 'mob')).toBe(false);
    expect(vitals.health).toBe(20);

    expect(vitals.damage(2, 'environment')).toBe(true);
    expect(vitals.health).toBe(18);
  });
});
