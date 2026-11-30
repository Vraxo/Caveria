import type { Player } from '../player/Player';
import type { World } from '../world/World';

export type WeatherPhase = 'clear' | 'rain' | 'storm';
export type LocalWeather = 'Clear' | 'Rain' | 'Thunderstorm' | 'Snow' | 'Snowstorm';

export interface WeatherSnapshot {
  phase: WeatherPhase;
  intensity: number;
  timeRemaining: number;
}

/** Narrow environment API used by systems that react to weather without owning it. */
export interface WeatherEnvironment {
  readonly phase: WeatherPhase;
  readonly intensity: number;
  readonly timeRemaining: number;
  readonly lightningFlash: number;
  readonly localWeather: LocalWeather;
  readonly exposedToSky: boolean;
  readonly cloudCover: number;
  restore(snapshot: WeatherSnapshot | undefined): void;
  snapshot(): WeatherSnapshot;
  update(dt: number): void;
  clearOrdinaryRain(): void;
  cycleWeather(): void;
  setWeather(phase: WeatherPhase): void;
  getMovementSpeedMultiplier(coldResistant?: boolean): number;
  getAmbientState(): { precipitation: number; storm: boolean; exposedToSky: boolean };
}

/** Low-cost clear-sky behavior for worlds that opt out of dynamic weather. */
export class ClearWeatherEnvironment implements WeatherEnvironment {
  public readonly phase = 'clear' as const;
  public readonly intensity = 0;
  public readonly timeRemaining = 75;
  public readonly lightningFlash = 0;
  public readonly localWeather = 'Clear' as const;

  public constructor(
    private readonly world: World,
    private readonly player: Player
  ) {}

  public get exposedToSky(): boolean {
    const packed = this.world.getPackedLight(
      this.player.position.x,
      this.player.position.y + this.player.eyeHeight,
      this.player.position.z
    );
    return ((packed >> 4) & 0xf) >= 14;
  }

  public get cloudCover(): number { return 0; }
  public restore(_snapshot: WeatherSnapshot | undefined): void {}
  public snapshot(): WeatherSnapshot {
    return { phase: 'clear', intensity: 0, timeRemaining: 75 };
  }
  public update(_dt: number): void {}
  public clearOrdinaryRain(): void {}
  public cycleWeather(): void {}
  public setWeather(_phase: WeatherPhase): void {}
  public getMovementSpeedMultiplier(_coldResistant = false): number { return 1; }
  public getAmbientState(): { precipitation: number; storm: boolean; exposedToSky: boolean } {
    return { precipitation: 0, storm: false, exposedToSky: this.exposedToSky };
  }
}

/** Stable dependency shared by game systems while the optional weather module loads asynchronously. */
export class WeatherEnvironmentController implements WeatherEnvironment {
  public constructor(private current: WeatherEnvironment) {}

  public attach(environment: WeatherEnvironment): void {
    this.current = environment;
  }

  public get phase(): WeatherPhase { return this.current.phase; }
  public get intensity(): number { return this.current.intensity; }
  public get timeRemaining(): number { return this.current.timeRemaining; }
  public get lightningFlash(): number { return this.current.lightningFlash; }
  public get localWeather(): LocalWeather { return this.current.localWeather; }
  public get exposedToSky(): boolean { return this.current.exposedToSky; }
  public get cloudCover(): number { return this.current.cloudCover; }
  public restore(snapshot: WeatherSnapshot | undefined): void { this.current.restore(snapshot); }
  public snapshot(): WeatherSnapshot { return this.current.snapshot(); }
  public update(dt: number): void { this.current.update(dt); }
  public clearOrdinaryRain(): void { this.current.clearOrdinaryRain(); }
  public cycleWeather(): void { this.current.cycleWeather(); }
  public setWeather(phase: WeatherPhase): void { this.current.setWeather(phase); }
  public getMovementSpeedMultiplier(coldResistant = false): number {
    return this.current.getMovementSpeedMultiplier(coldResistant);
  }
  public getAmbientState(): { precipitation: number; storm: boolean; exposedToSky: boolean } {
    return this.current.getAmbientState();
  }
}
