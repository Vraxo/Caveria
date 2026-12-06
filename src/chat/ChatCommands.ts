/**
 * Pure chat input handling for the in-game command line ([T]).
 * Time and weather commands respect their world mechanics; plain text is
 * echoed so the log reads like a (single-player) chat transcript.
 */

export type ChatWeatherPhase = 'clear' | 'rain' | 'storm';

export interface ChatCommandDeps {
  dayNightEnabled: boolean;
  weatherEnabled: boolean;
  setTimeOfDay(fraction: number): void;
  setWeather(phase: ChatWeatherPhase): void;
}

/**
 * Preset clock fractions: 0 = 06:00, 0.25 = noon, 0.5 = dusk, 0.75 = midnight
 * (matches DayNightCycle.timeOfDay: 0 -> 06:00, +0.25 -> 12:00).
 */
export const TIME_PRESETS = {
  day: 0.02,
  noon: 0.25,
  night: 0.55,
  midnight: 0.75,
} as const satisfies Record<string, number>;

const HELP_TEXT =
  'Commands: /time <day|noon|night|midnight|0-23>, /weather <clear|rain|storm>, /help';

export const WEATHER_ALIASES: Readonly<Record<string, ChatWeatherPhase>> = {
  clear: 'clear',
  rain: 'rain',
  storm: 'storm',
  thunder: 'storm',
  thunderstorm: 'storm',
};

/** Hour (0-23) to DayNightCycle fraction where 0 = 06:00. */
export function hourToTimeOfDay(hour: number): number {
  return (((hour - 6) % 24) + 24) % 24 / 24;
}

/**
 * Runs one line of chat input and returns the log line to display
 * (empty string for blank input). Never throws on malformed commands.
 */
export function runChatInput(raw: string, deps: ChatCommandDeps): string {
  const text = raw.trim();
  if (!text) return '';
  if (!text.startsWith('/')) return `You: ${text}`;

  const parts = text.slice(1).split(/\s+/).filter(Boolean);
  const command = (parts[0] ?? '').toLowerCase();
  const arg = (parts[1] ?? '').toLowerCase();

  switch (command) {
    case 'help':
      return HELP_TEXT;

    case 'time': {
      if (!deps.dayNightEnabled) return 'Time controls are disabled for this world.';
      // Accept both "/time day" and the familiar "/time set day" spelling.
      const key = (arg === 'set' ? (parts[2] ?? '').toLowerCase() : arg) as keyof typeof TIME_PRESETS;
      const preset = Object.hasOwn(TIME_PRESETS, key) ? TIME_PRESETS[key] : undefined;
      if (preset !== undefined) {
        deps.setTimeOfDay(preset);
        return `Time set to ${key}.`;
      }
      if (/^\d{1,2}$/.test(key)) {
        const hour = Number(key);
        if (hour <= 23) {
          deps.setTimeOfDay(hourToTimeOfDay(hour));
          return `Time set to ${String(hour).padStart(2, '0')}:00.`;
        }
      }
      return 'Usage: /time <day|noon|night|midnight|0-23>';
    }

    case 'weather': {
      if (!deps.weatherEnabled) return 'Weather controls are disabled for this world.';
      const phase = Object.hasOwn(WEATHER_ALIASES, arg) ? WEATHER_ALIASES[arg] : undefined;
      if (!phase) return 'Usage: /weather <clear|rain|storm>';
      deps.setWeather(phase);
      return `Weather set to ${phase}.`;
    }

    default:
      return `Unknown command: /${command}. Try /help`;
  }
}
