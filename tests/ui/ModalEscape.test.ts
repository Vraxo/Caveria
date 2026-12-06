import { describe, expect, it, vi } from 'vitest';
import { GameOverlayController } from '../../src/ui/GameOverlayController';

describe('gameplay modal Escape', () => {
  it('closes the modal immediately and defers pointer lock while Escape is held', () => {
    const consume = vi.fn();
    const close = vi.fn();
    const request = vi.fn();
    const overlay = Object.assign(Object.create(GameOverlayController.prototype), {
      isGameplayModalOpen: () => true,
      input: { consumeKeyPress: consume },
      onCloseGameplayModal: close,
      requestPlay: request,
      resumeOnEscapeRelease: false,
      pauseUnlockSuppressed: false,
    });
    const event = { code: 'Escape', repeat: false, preventDefault: vi.fn() };
    overlay.handleMenuKey(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(consume).toHaveBeenCalledWith('Escape');
    expect(overlay.pauseUnlockSuppressed).toBe(true);
    overlay.resumeGameplay();
    expect(request).not.toHaveBeenCalled();
  });
});
