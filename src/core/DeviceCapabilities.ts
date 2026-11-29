/** Returns true when the browser reports touch input capability or a coarse primary pointer. */
export function isTouchDevice(): boolean {
  if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || window.matchMedia?.('(pointer: coarse)').matches === true;
}
