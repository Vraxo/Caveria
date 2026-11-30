import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../src/player/Player';
import {
  ClearWeatherEnvironment,
  WeatherEnvironmentController,
  type WeatherEnvironment,
} from '../../src/rendering/WeatherEnvironment';
import type { World } from '../../src/world/World';

function createClearEnvironment() {
  const world = { getPackedLight: vi.fn(() => 14 << 4) } as unknown as World;
  const player = {
    position: { x: 3, y: 12, z: -5 },
    eyeHeight: 1.5,
  } as unknown as Player;
  return { environment: new ClearWeatherEnvironment(world, player), world };
}

describe('clear weather environment', () => {
  it('remains clear regardless of restored state or cycle requests', () => {
    const { environment } = createClearEnvironment();

    environment.restore({ phase: 'storm', intensity: 1, timeRemaining: 30 });
    environment.cycleWeather();
    environment.setWeather('storm');
    environment.clearOrdinaryRain();
    environment.update(60);

    expect(environment.phase).toBe('clear');
    expect(environment.intensity).toBe(0);
    expect(environment.lightningFlash).toBe(0);
    expect(environment.localWeather).toBe('Clear');
    expect(environment.cloudCover).toBe(0);
    expect(environment.snapshot()).toEqual({
      phase: 'clear', intensity: 0, timeRemaining: 75,
    });
    expect(environment.getMovementSpeedMultiplier()).toBe(1);
    expect(environment.getAmbientState()).toEqual({
      precipitation: 0, storm: false, exposedToSky: true,
    });
  });

  it('keeps sky-exposure queries available to systems without dynamic weather', () => {
    const { environment, world } = createClearEnvironment();

    expect(environment.exposedToSky).toBe(true);
    expect(world.getPackedLight).toHaveBeenCalledWith(3, 13.5, -5);
  });

  it('delegates to the optional weather system after it is attached', () => {
    const { environment: clear } = createClearEnvironment();
    const controller = new WeatherEnvironmentController(clear);
    const weather: WeatherEnvironment = {
      phase: 'storm',
      intensity: 0.8,
      timeRemaining: 24,
      lightningFlash: 0.4,
      localWeather: 'Thunderstorm',
      exposedToSky: true,
      cloudCover: 0.75,
      restore: vi.fn(),
      snapshot: vi.fn(() => ({ phase: 'storm' as const, intensity: 0.8, timeRemaining: 24 })),
      update: vi.fn(),
      clearOrdinaryRain: vi.fn(),
      cycleWeather: vi.fn(),
      setWeather: vi.fn(),
      getMovementSpeedMultiplier: vi.fn(() => 0.9),
      getAmbientState: vi.fn(() => ({ precipitation: 0.8, storm: true, exposedToSky: true })),
    };

    controller.attach(weather);
    controller.update(0.25);
    controller.cycleWeather();
    controller.setWeather('rain');
    controller.clearOrdinaryRain();
    controller.restore({ phase: 'rain', intensity: 0.5, timeRemaining: 10 });

    expect(controller.phase).toBe('storm');
    expect(controller.localWeather).toBe('Thunderstorm');
    expect(controller.cloudCover).toBe(0.75);
    expect(controller.getMovementSpeedMultiplier()).toBe(0.9);
    expect(controller.snapshot()).toEqual({
      phase: 'storm', intensity: 0.8, timeRemaining: 24,
    });
    expect(weather.update).toHaveBeenCalledWith(0.25);
    expect(weather.cycleWeather).toHaveBeenCalledOnce();
    expect(weather.setWeather).toHaveBeenCalledWith('rain');
    expect(weather.clearOrdinaryRain).toHaveBeenCalledOnce();
    expect(weather.restore).toHaveBeenCalledWith({
      phase: 'rain', intensity: 0.5, timeRemaining: 10,
    });
  });
});
