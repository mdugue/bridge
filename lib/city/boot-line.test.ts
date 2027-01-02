import { expect, test } from "bun:test";
import { createBootLine, GRACE_MS, isBootDownload } from "./boot-line";

const SPAWN = "33412_5656_2_sn";
const NEIGHBOUR = "33410_5656_2_sn";
const FAR = `/data/dresden/city_${SPAWN}_far.870304aa.glb.gz`;
const COARSE = `/data/dresden/terrain_${SPAWN}_l1.19183b92.glb.gz`;
const HORIZON = `/data/dresden/horizon_${SPAWN}.79bea154.png`;

/** A clock the test turns by hand. */
function fakeLater() {
  const timers = new Set<{ at: number; run: () => void }>();
  let now = 0;
  return {
    later: (run: () => void, ms: number) => {
      const timer = { at: now + ms, run };
      timers.add(timer);
      return () => timers.delete(timer);
    },
    pass(ms: number) {
      now += ms;
      for (const timer of timers) {
        if (timer.at <= now) {
          timers.delete(timer);
          timer.run();
        }
      }
    },
  };
}

/** Whether `promise` has settled by the next task. */
async function settled(promise: Promise<void>): Promise<boolean> {
  const pending = Symbol("pending");
  const tick = new Promise<typeof pending>((resolve) => {
    setTimeout(() => {
      resolve(pending);
    }, 0);
  });
  const first = await Promise.race([
    promise.then(
      () => true,
      () => true
    ),
    tick,
  ]);
  return first !== pending;
}

test("the boot's downloads are its tile's coarse ground, far buildings and rasters", () => {
  expect(isBootDownload(FAR, SPAWN)).toBe(true);
  expect(isBootDownload(COARSE, SPAWN)).toBe(true);
  expect(isBootDownload(HORIZON, SPAWN)).toBe(true);
  expect(
    isBootDownload(`/d/landcover_${SPAWN}.r1024.032fa33e.png`, SPAWN)
  ).toBe(true);
  // (as the packs they travel as: lib/city/raster-pack.ts, mesh-pack.ts)
  expect(isBootDownload(`/d/horizon_${SPAWN}.79bea154.rpk`, SPAWN)).toBe(true);
  expect(
    isBootDownload(`/d/landcover_${SPAWN}.r1024.032fa33e.rpk`, SPAWN)
  ).toBe(true);
  expect(isBootDownload(`/d/city_${SPAWN}_far.870304aa.glbp.gz`, SPAWN)).toBe(
    true
  );
  expect(isBootDownload(`/d/terrain_${SPAWN}_l1.19183b92.glbp.gz`, SPAWN)).toBe(
    true
  );
  expect(isBootDownload(`/d/city_${SPAWN}.da222229.glbp.gz`, SPAWN)).toBe(
    false
  );
  // the full buildings and the fine ground follow the first picture
  expect(isBootDownload(`/d/city_${SPAWN}.da222229.glb.gz`, SPAWN)).toBe(false);
  expect(isBootDownload(`/d/terrain_${SPAWN}_l0.5f1244e6.glb.gz`, SPAWN)).toBe(
    false
  );
  // a neighbour's are nobody's
  expect(isBootDownload(`/d/terrain_${NEIGHBOUR}_l1.aa.glb.gz`, SPAWN)).toBe(
    false
  );
  expect(isBootDownload(`/d/svf_${NEIGHBOUR}.aa.png`, SPAWN)).toBe(false);
  expect(isBootDownload(`/d/dressing_${SPAWN}.c.drs.gz`, SPAWN)).toBe(false);
});

test("nothing waits before the stream has asked for a boot download", async () => {
  const line = createBootLine(fakeLater().later);
  expect(await settled(line.wait())).toBe(true);
  line.begin(SPAWN);
  // a boot whose tile is never asked for (a recovered page looking away)
  expect(line.held()).toBe(false);
  expect(await settled(line.wait())).toBe(true);
});

test("others wait until the boot's bytes and its ground's rasters are in", async () => {
  const clock = fakeLater();
  const line = createBootLine(clock.later);
  line.begin(SPAWN);
  const far = line.claim(FAR);
  const coarse = line.claim(COARSE);
  expect(line.claim(`/d/city_${NEIGHBOUR}_far.aa.glb.gz`)).toBeNull();
  const other = line.wait();
  expect(await settled(other)).toBe(false);
  coarse?.();
  // the ground's rasters are asked for once its glTF is parsed
  clock.pass(GRACE_MS - 1);
  const horizon = line.claim(HORIZON);
  clock.pass(GRACE_MS * 2);
  far?.();
  expect(await settled(other)).toBe(false);
  horizon?.();
  line.groundIn(NEIGHBOUR);
  expect(line.held()).toBe(true);
  line.groundIn(SPAWN);
  expect(line.held()).toBe(false);
  expect(await settled(other)).toBe(true);
  // and from then on nothing is the boot's
  expect(line.claim(HORIZON)).toBeNull();
});

test("the ground reported while a boot download runs frees the line at its end", async () => {
  const line = createBootLine(fakeLater().later);
  line.begin(SPAWN);
  const far = line.claim(FAR);
  line.groundIn(SPAWN);
  expect(line.held()).toBe(true);
  far?.();
  far?.();
  expect(line.held()).toBe(false);
});

test("a ground that never reports holds the line only for the grace", async () => {
  const clock = fakeLater();
  const line = createBootLine(clock.later);
  line.begin(SPAWN);
  line.claim(FAR)?.();
  const other = line.wait();
  clock.pass(GRACE_MS - 1);
  expect(await settled(other)).toBe(false);
  clock.pass(1);
  expect(await settled(other)).toBe(true);
});

test("the boot's end frees every waiter; an aborted one leaves with the abort", async () => {
  const line = createBootLine(fakeLater().later);
  line.begin(SPAWN);
  const far = line.claim(FAR);
  const gone = new AbortController();
  const left = line.wait(gone.signal);
  const stays = line.wait();
  gone.abort();
  await expect(left).rejects.toThrow();
  expect(await settled(stays)).toBe(false);
  line.end();
  expect(await settled(stays)).toBe(true);
  // a claim that outlives its boot counts for none in the next
  line.begin(NEIGHBOUR);
  far?.();
  expect(line.held()).toBe(false);
});
