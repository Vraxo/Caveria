import { describe, expect, it } from 'vitest';
import { applyChatSuggestion, getChatSuggestions } from '../../src/chat/ChatSuggestions';

const enabled = { dayNightEnabled: true, weatherEnabled: true };
const values = (text: string, caret = text.length) => getChatSuggestions(text, caret, enabled).options.map((option) => option.value);

describe('chat command suggestions', () => {
  it('suggests commands only after a slash, case-insensitively', () => {
    expect(values('hello')).toEqual([]);
    expect(values('/')).toEqual(['time', 'weather', 'help']);
    expect(values('  /WE')).toEqual(['weather']);
    expect(values('/unknown ')).toEqual([]);
  });

  it('suggests valid presets, numeric hours, aliases, and optional set', () => {
    expect(values('/time ')).toContain('set');
    expect(values('/time n')).toEqual(['noon', 'night']);
    expect(values('/time set 2')).toEqual(['2', '20', '21', '22', '23']);
    expect(values('/weather th')).toEqual(['thunder', 'thunderstorm']);
    expect(values('/help ')).toEqual([]);
    expect(values('/time day extra')).toEqual([]);
  });

  it('hides commands and arguments disabled by the world', () => {
    const disabled = { dayNightEnabled: false, weatherEnabled: false };
    expect(getChatSuggestions('/', 1, disabled).options.map((option) => option.value)).toEqual(['help']);
    expect(getChatSuggestions('/time ', 6, disabled).options).toEqual([]);
    expect(getChatSuggestions('/weather ', 9, disabled).options).toEqual([]);
  });

  it('replaces the token at the caret while preserving other text', () => {
    const input = '/tiME night';
    const suggestion = getChatSuggestions(input, 3, enabled);
    const result = applyChatSuggestion(input, suggestion, suggestion.options[0]);
    expect(result).toEqual({ value: '/time night', caret: 6 });
    const arg = getChatSuggestions('/time niXYZ tail', 8, enabled);
    expect(applyChatSuggestion('/time niXYZ tail', arg, arg.options[0])).toEqual({ value: '/time night tail', caret: 11 });
  });
});
