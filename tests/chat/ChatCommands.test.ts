import { describe, expect, it, vi } from 'vitest';
import {
  hourToTimeOfDay,
  runChatInput,
  TIME_PRESETS,
  type ChatCommandDeps,
} from '../../src/chat/ChatCommands';

function createDeps(overrides: Partial<ChatCommandDeps> = {}): ChatCommandDeps {
  return {
    dayNightEnabled: true,
    weatherEnabled: true,
    setTimeOfDay: vi.fn(),
    setWeather: vi.fn(),
    ...overrides,
  };
}

describe('chat commands', () => {
  it('echoes plain text as a chat message', () => {
    const deps = createDeps();
    expect(runChatInput('  hello there  ', deps)).toBe('You: hello there');
    expect(runChatInput('   ', deps)).toBe('');
    expect(deps.setTimeOfDay).not.toHaveBeenCalled();
  });

  it('sets time from presets, MC-style "set" spelling, and hours', () => {
    const deps = createDeps();

    expect(runChatInput('/time night', deps)).toBe('Time set to night.');
    expect(deps.setTimeOfDay).toHaveBeenCalledWith(TIME_PRESETS.night);

    expect(runChatInput('/time set noon', deps)).toBe('Time set to noon.');
    expect(deps.setTimeOfDay).toHaveBeenCalledWith(TIME_PRESETS.noon);

    expect(runChatInput('/time 18', deps)).toBe('Time set to 18:00.');
    // 18:00 -> fraction 0.5 (timeOfDay 0 = 06:00).
    expect(deps.setTimeOfDay).toHaveBeenLastCalledWith(0.5);

    expect(runChatInput('/time set 18', deps)).toBe('Time set to 18:00.');
    expect(deps.setTimeOfDay).toHaveBeenLastCalledWith(0.5);

    expect(runChatInput('/time midnight', deps)).toBe('Time set to midnight.');
    expect(deps.setTimeOfDay).toHaveBeenCalledWith(TIME_PRESETS.midnight);
  });

  it('converts hours with 06:00 as the origin', () => {
    expect(hourToTimeOfDay(6)).toBe(0);
    expect(hourToTimeOfDay(12)).toBeCloseTo(0.25, 10);
    expect(hourToTimeOfDay(0)).toBeCloseTo(0.75, 10);
    expect(hourToTimeOfDay(3)).toBeCloseTo(0.875, 10);
  });

  it('rejects malformed time commands with usage help', () => {
    const deps = createDeps();
    expect(runChatInput('/time', deps)).toContain('Usage: /time');
    expect(runChatInput('/time banana', deps)).toContain('Usage: /time');
    expect(runChatInput('/time 24', deps)).toContain('Usage: /time');
    expect(runChatInput('/time set 24', deps)).toContain('Usage: /time');
    expect(runChatInput('/time constructor', deps)).toContain('Usage: /time');
    expect(deps.setTimeOfDay).not.toHaveBeenCalled();
  });

  it('gates time commands behind the day/night mechanic', () => {
    const deps = createDeps({ dayNightEnabled: false });
    expect(runChatInput('/time day', deps)).toBe('Time controls are disabled for this world.');
    expect(deps.setTimeOfDay).not.toHaveBeenCalled();
  });

  it('sets weather phases with aliases, gated by the weather mechanic', () => {
    const deps = createDeps();
    expect(runChatInput('/weather storm', deps)).toBe('Weather set to storm.');
    expect(deps.setWeather).toHaveBeenCalledWith('storm');
    expect(runChatInput('/weather thunder', deps)).toBe('Weather set to storm.');
    expect(deps.setWeather).toHaveBeenLastCalledWith('storm');
    expect(runChatInput('/weather clear', deps)).toBe('Weather set to clear.');
    expect(deps.setWeather).toHaveBeenLastCalledWith('clear');
    expect(runChatInput('/weather sunny', deps)).toContain('Usage: /weather');
    expect(runChatInput('/weather constructor', deps)).toContain('Usage: /weather');

    const disabled = createDeps({ weatherEnabled: false });
    expect(runChatInput('/weather rain', disabled)).toBe(
      'Weather controls are disabled for this world.'
    );
    expect(disabled.setWeather).not.toHaveBeenCalled();
  });

  it('answers /help and reports unknown commands', () => {
    const deps = createDeps();
    expect(runChatInput('/help', deps)).toContain('/time');
    expect(runChatInput('/help', deps)).toContain('/weather');
    expect(runChatInput('/teleport 1 2 3', deps)).toBe(
      'Unknown command: /teleport. Try /help'
    );
    expect(runChatInput('/', deps)).toContain('Unknown command');
  });
});
