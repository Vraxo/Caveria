import { Game } from './core/Game';
import {
  loadTexturePackManifest,
  loadTexturePackTiles,
  resolveTexturePack,
} from './rendering/textures/TexturePacks';
import { readSettings } from './settings/GameSettings';
import { LoadingScreen } from './ui/LoadingScreen';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Canvas #game-canvas not found');
}
const gameCanvas = canvas;

async function waitForPaint(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function boot(): Promise<void> {
  let instance: Game | null = null;
  // Expose the Game instance so devtools can call game.atlas.downloadTiles() or game.setTexturePack().
  // The property exists from the start; `instance` is set once the game is constructed.
  Object.defineProperty(window, 'game', { configurable: true, get: () => instance });

  const loadingScreen = new LoadingScreen();
  loadingScreen.show('Reading texture pack catalog...', 0.02);

  const texturePacks = await loadTexturePackManifest();
  const activePack = resolveTexturePack(texturePacks, readSettings().texturePack);
  loadingScreen.setProgress(0.06, `Loading ${activePack.name} textures...`);

  const loadedTiles = await loadTexturePackTiles(activePack, (completed, total) => {
    const fraction = total === 0 ? 1 : completed / total;
    const status = total === 0
      ? `Preparing ${activePack.name} textures...`
      : `Loading ${activePack.name} textures (${completed}/${total})...`;
    loadingScreen.setProgress(0.06 + fraction * 0.24, status);
  });

  loadingScreen.setProgress(0.32, 'Building texture atlas...');
  await waitForPaint();

  const game = new Game(
    gameCanvas,
    loadedTiles,
    texturePacks,
    activePack.id,
    true,
    loadingScreen
  );
  instance = game;

  loadingScreen.setProgress(0.38, 'Preparing gameplay systems...');
  await waitForPaint();

  await game.initializeWorld((fraction, status) => {
    loadingScreen.setProgress(0.38 + fraction * 0.60, status);
  });

  game.start();
  loadingScreen.hide();
}

void boot();
