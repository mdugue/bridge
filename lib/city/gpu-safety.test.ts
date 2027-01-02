import { expect, test } from "bun:test";
import {
  clearedSafety,
  decayedSafety,
  frameLoss,
  lossSeenByPage,
  parseStoredSafety,
  raisedSafety,
  resolveSafety,
  restoresLook,
  SAFETY_DECAY_MS,
  safetyOverride,
  safetyStanding,
  shadowTilesStream,
} from "./gpu-safety";
import type { StoredSafety } from "./gpu-safety";

const DAY = 24 * 60 * 60 * 1000;

/** The boot of one page: its level, and the record it leaves stored. */
function boot(
  stored: StoredSafety | null,
  now: number,
  previousCrash: string | null = null,
  override: ReturnType<typeof safetyOverride> = null
) {
  const { level, store } = resolveSafety({
    stored,
    previousCrash,
    override,
    now,
  });
  return { level, stored: store ?? stored };
}

test("a device that never crashed boots at level 0", () => {
  expect(boot(null, 0).level).toBe(0);
});

test("a previous page that died in use raises the level once per record", () => {
  const first = boot(null, 1000, "2026-10-04T04:26:00Z");
  expect(first.level).toBe(1);
  // the next page sees the same record (it died before writing its own)
  const again = boot(first.stored, 2000, "2026-10-04T04:26:00Z");
  expect(again.level).toBe(1);
  // another page that died raises it again, up to the lightest page
  let { stored } = again;
  for (const [i, start] of ["a", "b", "c", "d"].entries()) {
    ({ stored } = boot(stored, 3000 + i, start));
  }
  expect(decayedSafety(stored, 4000)).toBe(3);
});

test("a level falls by one per three days since it was last raised", () => {
  const stored: StoredSafety = { level: 3, raisedAt: 0 };
  expect(decayedSafety(stored, SAFETY_DECAY_MS - 1)).toBe(3);
  expect(decayedSafety(stored, SAFETY_DECAY_MS)).toBe(2);
  expect(decayedSafety(stored, 2 * SAFETY_DECAY_MS + DAY)).toBe(1);
  expect(decayedSafety(stored, 30 * DAY)).toBe(0);
  // a clock set back gains nothing
  expect(decayedSafety(stored, -DAY)).toBe(3);
  // a raise after the decay starts from where the level stands now
  expect(raisedSafety(stored, 0, 2 * SAFETY_DECAY_MS).level).toBe(2);
});

test("a raise ends above the page's own level and keeps the counted crash", () => {
  // a page on ?safety=2 with nothing stored loses its GPU
  expect(raisedSafety(null, 2, 0).level).toBe(3);
  const stored: StoredSafety = { level: 1, raisedAt: 0, crash: "x" };
  expect(raisedSafety(stored, 0, 10)).toEqual({
    level: 2,
    raisedAt: 10,
    crash: "x",
  });
});

test("a page raises once per incident: its lost GPU renews its emergency's raise", () => {
  // the emergency of the page started at "A", running at level 1
  const emergency = raisedSafety({ level: 1, raisedAt: 0 }, 1, 10, "A");
  expect(emergency).toEqual({ level: 2, raisedAt: 10, raisedBy: "A" });
  // the loss that follows on the same page: still a level above the page
  expect(raisedSafety(emergency, 1, 20, "A")).toEqual({
    level: 2,
    raisedAt: 20,
    raisedBy: "A",
  });
  // a loss with no emergency before it raises by one, as ever
  expect(raisedSafety({ level: 1, raisedAt: 0 }, 1, 20, "A").level).toBe(2);
  // another page's raise, or a request on top (Leichter weiter), adds one
  expect(raisedSafety(emergency, 1, 20, "B").level).toBe(3);
  expect(raisedSafety(emergency, 1, 20).level).toBe(3);
});

test("a page that died after raising the level itself raises nothing more", () => {
  const stored: StoredSafety = { level: 2, raisedAt: 0, raisedBy: "A" };
  expect(boot(stored, 10, "A")).toEqual({
    level: 2,
    stored: { level: 2, raisedAt: 0, raisedBy: "A", crash: "A" },
  });
  // another page that died is a crash of its own
  expect(boot(stored, 10, "B").level).toBe(3);
});

test("a reset puts the device back to full detail and keeps what was counted", () => {
  const stored: StoredSafety = {
    level: 2,
    raisedAt: 0,
    crash: "A",
    raisedBy: "B",
  };
  const cleared = clearedSafety(stored);
  expect(cleared).toEqual({ level: 0, raisedAt: 0, crash: "A", raisedBy: "B" });
  // the next page boots at full detail, and the counted crash stays counted
  expect(boot(cleared, 10, "A").level).toBe(0);
  // the death of the page that raised it itself raises nothing either
  expect(boot(cleared, 10, "B").level).toBe(0);
  // a new crash raises it again, from 0
  expect(boot(cleared, 10, "C").level).toBe(1);
});

test("the sidebar's standing: the page's level, the next page's, and when it falls", () => {
  const stored: StoredSafety = { level: 2, raisedAt: 1000 };
  expect(safetyStanding(2, stored, null, 1000 + DAY)).toEqual({
    level: 2,
    pinned: false,
    next: 2,
    fallsAt: 1000 + SAFETY_DECAY_MS,
  });
  // one step later it falls to 1, and on at the next step
  expect(safetyStanding(2, stored, null, 1000 + SAFETY_DECAY_MS)).toEqual({
    level: 2,
    pinned: false,
    next: 1,
    fallsAt: 1000 + 2 * SAFETY_DECAY_MS,
  });
  // at 0 nothing falls: nothing stored, worn off, or reset
  expect(safetyStanding(0, null, null, 0).fallsAt).toBeNull();
  expect(safetyStanding(0, stored, null, 30 * DAY).fallsAt).toBeNull();
  expect(safetyStanding(2, clearedSafety(stored), null, 2000)).toEqual({
    level: 2,
    pinned: false,
    next: 0,
    fallsAt: null,
  });
  // a clock set back counts no time passed
  expect(safetyStanding(2, stored, null, 0).fallsAt).toBe(
    1000 + SAFETY_DECAY_MS
  );
  // ?safety=N pins the page, whatever is stored
  expect(safetyStanding(3, stored, 3, 2000).pinned).toBe(true);
});

test("?safety=N sets one page's level and stores nothing", () => {
  expect(safetyOverride("?safety=2")).toBe(2);
  expect(safetyOverride("?scene=lite&safety=0")).toBe(0);
  for (const search of [
    "",
    "?safety=4",
    "?safety=-1",
    "?safety=1.5",
    "?safety=",
  ]) {
    expect(safetyOverride(search)).toBeNull();
  }
  const stored: StoredSafety = { level: 3, raisedAt: 0 };
  expect(
    resolveSafety({ stored, previousCrash: "y", override: 0, now: 1 })
  ).toEqual({ level: 0, store: null });
});

test("a stored record that is not one counts as nothing stored", () => {
  for (const raw of [
    null,
    "",
    "not json",
    "null",
    '{"level":7,"raisedAt":0}',
    '{"level":1.5,"raisedAt":0}',
    '{"level":1}',
    '{"level":1,"raisedAt":"yesterday"}',
  ]) {
    expect(parseStoredSafety(raw)).toBeNull();
  }
  expect(parseStoredSafety('{"level":2,"raisedAt":5,"crash":"z"}')).toEqual({
    level: 2,
    raisedAt: 5,
    crash: "z",
  });
  expect(
    parseStoredSafety('{"level":2,"raisedAt":5,"raisedBy":"y","crash":7}')
  ).toEqual({ level: 2, raisedAt: 5, raisedBy: "y" });
});

test("a frame that throws on a GPU that still answers is a bug, not a loss", () => {
  const signs = { allocation: false, emergency: false, answers: () => true };
  expect(frameLoss("lost", signs)).toBe("failed");
  // what says the GPU ran out
  expect(frameLoss("lost", { ...signs, allocation: true })).toBe("lost");
  expect(frameLoss("lost", { ...signs, emergency: true })).toBe("lost");
  expect(frameLoss("lost", { ...signs, answers: () => false })).toBe("lost");
  // a reclaim stays one, and is not probed
  let probed = false;
  const answers = () => {
    probed = true;
    return true;
  };
  expect(frameLoss("reclaimed", { ...signs, answers })).toBe("reclaimed");
  expect(probed).toBe(false);
});

test("a loss the scene tells just after a return is a reclaim by the page's word", () => {
  const inUse = { hidden: false, resumedS: undefined };
  expect(lossSeenByPage("lost", inUse)).toBe("lost");
  expect(lossSeenByPage("failed", inUse)).toBe("failed");
  // back from a long absence within the window, or hidden now
  expect(lossSeenByPage("lost", { hidden: false, resumedS: 0 })).toBe(
    "reclaimed"
  );
  expect(lossSeenByPage("failed", { hidden: false, resumedS: 4.9 })).toBe(
    "reclaimed"
  );
  expect(lossSeenByPage("lost", { hidden: true, resumedS: undefined })).toBe(
    "reclaimed"
  );
  // past the window the loss is the page's own
  expect(lossSeenByPage("lost", { hidden: false, resumedS: 5 })).toBe("lost");
});

test("the shadow camera streams nothing on a phone, nor from level 2; the look starts plain from level 2", () => {
  expect([0, 1, 2, 3].map((l) => shadowTilesStream(l as 0, "desktop"))).toEqual(
    [true, true, false, false]
  );
  expect([0, 1, 2, 3].map((l) => shadowTilesStream(l as 0, "mobile"))).toEqual([
    false,
    false,
    false,
    false,
  ]);
  expect([0, 1, 2, 3].map((l) => restoresLook(l as 0))).toEqual([
    true,
    true,
    false,
    false,
  ]);
});
