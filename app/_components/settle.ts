/**
 * For the HUD's calls into the scene, in a module of its own: a part of
 * the HUD that comes in its own chunk takes it without the scene's client
 * (scene-client.ts), whose modules the page and the worker share — one
 * more chunk that names them has the bundler cut their shared ones anew
 * and send much of them twice.
 */

/** A scene call the HUD does not wait on: a failure is reported as an
 *  uncaught one would be (crash trail, Sentry). */
export function settle(call: Promise<unknown> | undefined): void {
  const settled = async () => {
    try {
      await call;
    } catch (error) {
      reportError(error);
    }
  };
  void settled();
}
