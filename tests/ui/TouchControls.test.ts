import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input } from '../../src/core/Input';
import { TouchControls } from '../../src/ui/TouchControls';

type Listener = (event: any) => void;

class StubElement {
  readonly listeners = new Map<string, Listener[]>();
  readonly attributes = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly classList = {
    add: (name: string): void => { this.classes.add(name); },
    remove: (name: string): void => { this.classes.delete(name); },
    contains: (name: string): boolean => this.classes.has(name),
    toggle: (name: string, force?: boolean): boolean => {
      const shouldAdd = force ?? !this.classes.has(name);
      if (shouldAdd) this.classes.add(name);
      else this.classes.delete(name);
      return shouldAdd;
    },
  };
  readonly style: Record<string, string> = {};
  textContent = '';
  title = '';

  addEventListener(type: string, listener: Listener): void {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  setPointerCapture(): void {}

  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 120, height: 120 };
  }

  dispatch(type: string, event: Record<string, any> = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  dispatchPointer(type: string, pointerId: number, clientX = 60, clientY = 60): void {
    this.dispatch(type, {
      pointerId,
      pointerType: 'touch',
      clientX,
      clientY,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });
  }
}

function setupTouchControls(): {
  controls: TouchControls;
  input: Input;
  elements: Map<string, StubElement>;
  dispatchWindowEvent: (type: string) => void;
} {
  const ids = [
    'touch-controls',
    'touch-joystick',
    'touch-joystick-knob',
    'touch-mine-btn',
    'touch-use-btn',
    'touch-jump-btn',
    'touch-sneak-btn',
    'touch-sprint-btn',
    'touch-pause-btn',
    'touch-inv-btn',
    'touch-drop-btn',
    'touch-fly-btn',
  ];
  const elements = new Map(ids.map((id) => [id, new StubElement()]));
  const canvas = new StubElement();
  const windowEvents = new StubElement();
  const documentEvents = new StubElement();
  const body = new StubElement();

  vi.stubGlobal('window', {
    addEventListener: windowEvents.addEventListener.bind(windowEvents),
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('document', {
    pointerLockElement: null,
    body,
    addEventListener: documentEvents.addEventListener.bind(documentEvents),
    exitPointerLock: vi.fn(),
    getElementById: (id: string) => elements.get(id) ?? null,
  });

  const input = new Input(canvas as unknown as HTMLElement);
  const controls = new TouchControls({
    canvas: canvas as unknown as HTMLElement,
    input,
    onPause: vi.fn(),
    onInventory: vi.fn(),
    onDrop: vi.fn(),
    onToggleFly: vi.fn(),
  });
  controls.setVisible(true);

  return {
    controls,
    input,
    elements,
    dispatchWindowEvent: (type) => windowEvents.dispatch(type),
  };
}

describe('TouchControls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('toggles sprint explicitly and preserves full-forward joystick auto-sprint', () => {
    const { input, elements } = setupTouchControls();
    const sprint = elements.get('touch-sprint-btn')!;
    const joystick = elements.get('touch-joystick')!;

    sprint.dispatchPointer('pointerdown', 1);
    expect(input.isKeyDown('ControlLeft')).toBe(true);
    expect(sprint.getAttribute('aria-pressed')).toBe('true');

    sprint.dispatchPointer('pointerdown', 2);
    expect(input.isKeyDown('ControlLeft')).toBe(false);
    expect(sprint.getAttribute('aria-pressed')).toBe('false');

    joystick.dispatchPointer('pointerdown', 3, 60, 60);
    joystick.dispatchPointer('pointermove', 3, 60, 0);
    expect(input.virtualMoveForward).toBe(1);
    expect(input.isKeyDown('ControlLeft')).toBe(true);

    joystick.dispatchPointer('pointerup', 3, 60, 0);
    expect(input.virtualMoveForward).toBe(0);
    expect(input.isKeyDown('ControlLeft')).toBe(false);
  });

  it('releases held actions on blur and accepts a new touch afterward', () => {
    const { input, elements, dispatchWindowEvent } = setupTouchControls();
    const jump = elements.get('touch-jump-btn')!;

    jump.dispatchPointer('pointerdown', 4);
    expect(input.isKeyDown('Space')).toBe(true);

    dispatchWindowEvent('blur');
    expect(input.isKeyDown('Space')).toBe(false);

    jump.dispatchPointer('pointerdown', 5);
    expect(input.isKeyDown('Space')).toBe(true);
    jump.dispatchPointer('pointerup', 5);
    expect(input.isKeyDown('Space')).toBe(false);
  });
});
