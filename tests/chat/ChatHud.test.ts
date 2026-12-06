import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatHud } from '../../src/ui/ChatHud';
import { getChatSuggestions } from '../../src/chat/ChatSuggestions';

class FakeElement {
  value = '';
  id = '';
  type = '';
  className = '';
  textContent = '';
  selectionStart: number | null = 0;
  children: FakeElement[] = [];
  attributes = new Map<string, string>();
  hidden = true;
  listeners = new Map<string, Array<(event: any) => void>>();
  classList = {
    add: (name: string) => { if (name === 'hidden') this.hidden = true; },
    remove: (name: string) => { if (name === 'hidden') this.hidden = false; },
    toggle: (name: string, state: boolean) => { if (name === 'hidden') this.hidden = state; },
  };
  addEventListener(name: string, cb: (event: any) => void) {
    const handlers = this.listeners.get(name) ?? [];
    handlers.push(cb); this.listeners.set(name, handlers);
  }
  dispatch(name: string, code = '') {
    const event = { code, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    for (const cb of this.listeners.get(name) ?? []) cb(event);
    return event;
  }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  replaceChildren() { this.children = []; }
  append(...children: FakeElement[]) { this.children.push(...children); }
  appendChild(child: FakeElement) { this.children.push(child); }
  focus() {}
  blur() {}
  scrollIntoView() {}
  setSelectionRange(start: number) { this.selectionStart = start; }
  get childElementCount() { return this.children.length; }
}

afterEach(() => vi.unstubAllGlobals());

describe('ChatHud completion', () => {
  it('navigates, completes without submitting, accepts clicks, and clears on close', () => {
    const elements = new Map<string, FakeElement>();
    for (const id of ['chat-log', 'chat-input-row', 'chat-input', 'chat-suggestions', 'chat-hud']) elements.set(id, new FakeElement());
    vi.stubGlobal('document', { getElementById: (id: string) => elements.get(id), createElement: () => new FakeElement() });
    const submit = vi.fn(() => '');
    const closed = vi.fn();
    const hud = new ChatHud({ submit, onClosed: closed, suggest: (text, caret) => getChatSuggestions(text, caret, { dayNightEnabled: true, weatherEnabled: true }) });
    hud.open();
    const input = elements.get('chat-input')!;
    const list = elements.get('chat-suggestions')!;
    input.value = '/'; input.selectionStart = 1; input.dispatch('input');
    expect(list.children).toHaveLength(3);
    expect(input.attributes.get('aria-expanded')).toBe('true');
    input.dispatch('keydown', 'ArrowDown');
    expect(input.attributes.get('aria-activedescendant')).toBe('chat-suggestion-1');
    const tab = input.dispatch('keydown', 'Tab');
    expect(tab.preventDefault).toHaveBeenCalledOnce();
    expect(input.value).toBe('/weather ');
    expect(submit).not.toHaveBeenCalled();
    list.children[1].dispatch('click');
    expect(input.value).toBe('/weather rain');
    input.dispatch('keydown', 'Enter');
    expect(submit).toHaveBeenCalledWith('/weather rain');
    expect(closed).toHaveBeenCalledOnce();
    expect(list.hidden).toBe(true);
    expect(input.attributes.get('aria-expanded')).toBe('false');
  });
});
