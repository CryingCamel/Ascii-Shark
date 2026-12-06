/**
 * 2026-12-06: Codex click-ripple adapter backed by shared packages/core/ripple.ts.
 * Accepts normalized [0..1] click coordinates from the native WM_INPUT hook and
 * delegates clamping, rendering, and 8s idle WebGL2 teardown to RippleLayer.
 */
import { RippleLayer } from '../../core/ripple';

export class RippleCanvas extends RippleLayer {
  override press(normX: number, normY: number, now: number) {
    super.press(normX, normY, now, true);
  }
}
