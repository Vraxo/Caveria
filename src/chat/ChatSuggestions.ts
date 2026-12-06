import { TIME_PRESETS, WEATHER_ALIASES } from './ChatCommands';

export interface ChatSuggestion {
  /** Replacement for the token containing the caret. */
  value: string;
  description: string;
  /** Add a space after completing this token if no suffix is present. */
  continueCommand?: boolean;
}
export interface ChatSuggestionResult {
  start: number;
  end: number;
  options: ChatSuggestion[];
}
export interface ChatSuggestionAvailability { dayNightEnabled: boolean; weatherEnabled: boolean }

/** Suggest only syntactically valid tokens; replace the whole token under the caret. */
export function getChatSuggestions(input: string, caret: number, availability: ChatSuggestionAvailability): ChatSuggestionResult {
  const empty = { start: caret, end: caret, options: [] };
  if (!Number.isInteger(caret) || caret < 0 || caret > input.length) return empty;
  const slash = input.search(/\S/);
  if (slash < 0 || input[slash] !== '/' || caret <= slash) return empty;
  const tokens = [...input.slice(slash + 1).matchAll(/\S+/g)].map((match) => ({
    value: match[0], start: slash + 1 + match.index!, end: slash + 1 + match.index! + match[0].length,
  }));
  let index = tokens.findIndex((token) => caret >= token.start && caret <= token.end);
  let start: number, end: number;
  if (index >= 0) {
    start = tokens[index].start;
    end = tokens[index].end;
  } else {
    index = tokens.filter((token) => token.end < caret).length;
    start = end = caret;
  }
  const prefix = input.slice(start, caret).toLowerCase();
  const command = tokens[0]?.value.toLowerCase() ?? '';
  let choices: ChatSuggestion[] = [];
  if (index === 0) {
    choices = [
      ...(availability.dayNightEnabled ? [{ value: 'time', description: 'Change the time of day', continueCommand: true }] : []),
      ...(availability.weatherEnabled ? [{ value: 'weather', description: 'Change the weather', continueCommand: true }] : []),
      { value: 'help', description: 'List available commands' },
    ];
  } else if (command === 'time' && availability.dayNightEnabled &&
    (index === 1 || (index === 2 && tokens[1]?.value.toLowerCase() === 'set'))) {
    choices = [
      ...(index === 1 ? [{ value: 'set', description: 'Set time (optional)', continueCommand: true }] : []),
      ...Object.keys(TIME_PRESETS).map((value) => ({ value, description: 'Time preset' })),
      ...Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), description: `${String(hour).padStart(2, '0')}:00` })),
    ];
  } else if (command === 'weather' && availability.weatherEnabled && index === 1) {
    choices = Object.entries(WEATHER_ALIASES).map(([value, phase]) => ({
      value, description: value === phase ? `${phase[0].toUpperCase()}${phase.slice(1)} weather` : 'Alias for storm',
    }));
  }
  return { start, end, options: choices.filter((item) => item.value.startsWith(prefix)) };
}

/** Complete a token without deleting later text. */
export function applyChatSuggestion(input: string, result: ChatSuggestionResult, suggestion: ChatSuggestion): { value: string; caret: number } {
  const suffix = input.slice(result.end);
  const space = suggestion.continueCommand && !/^\s/.test(suffix) ? ' ' : '';
  const before = input.slice(0, result.start) + suggestion.value + space;
  const caret = before.length + (suggestion.continueCommand && !space && /^\s/.test(suffix) ? 1 : 0);
  return { value: before + suffix, caret };
}
