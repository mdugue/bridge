/**
 * Runs steps that only touch the HUD, or read the canvas as it is, with
 * the render loop held (poc-debug.ts `hold`). Every Playwright action
 * waits on animation frames — a click on two, to see the target stand
 * still — and under SwiftShader each scene frame holds the main thread for
 * half a second or more, so one click in the menu cost several seconds
 * (up to ten on a shared runner). Held, the same steps run about three times
 * faster. Nothing inside may wait on scene frames.
 */
import type { Page } from "@playwright/test";

export async function withFramesHeld(
  target: Page,
  steps: () => Promise<void>
): Promise<void> {
  const hold = async (on: boolean) =>
    await target.evaluate((value) => {
      if (window.__poc) {
        window.__poc.hold = value;
      }
    }, on);
  await hold(true);
  try {
    await steps();
  } finally {
    await hold(false);
  }
}
