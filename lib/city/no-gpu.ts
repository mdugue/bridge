/**
 * The sentence for a browser without WebGPU, the only backend the viewer
 * draws with (ADR 0027) — the preflight's, and the scene's when no
 * adapter turns up after all (hardware acceleration off, a blocklisted
 * GPU, a headless browser): a browser that only advertises WebGPU passes the
 * preflight. Here, not with the page's checks, because the reports read
 * it too: a boot that ends on it is the device's, not the viewer's
 * (crash-reports.ts).
 */
export const NO_GPU_MESSAGE =
  "Dieser Viewer braucht WebGPU, das dieser Browser oder dieses Gerät " +
  "nicht bereitstellt. Bitte einen aktuellen Browser (Chrome, Edge, " +
  "Safari ab iOS/macOS 26) mit aktivierter Hardwarebeschleunigung " +
  "verwenden.";
