import { expect, test } from "bun:test";
import { createLookState } from "@/lib/city/look-state";
import type { RenderStyle } from "@/lib/city/render-style";
import type { StyleRun } from "./post-stack";
import { createStyleSwitch } from "./style-switch";
import type { StyleComing } from "./style-switch";

/** Lets what was ended or failed be heard. */
const settle = async () => {
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
};

/** A switch over a real look store, its builds ended by the test. */
function setUp() {
  const asked = createLookState();
  const coming: (StyleComing | null)[] = [];
  const shown: RenderStyle[] = [];
  const builds: {
    style: RenderStyle;
    run: StyleRun;
    end: () => void;
    fail: () => void;
  }[] = [];
  const look = createStyleSwitch(asked, (now) => {
    coming.push(now);
  });
  look.subscribe(({ style }) => {
    shown.push(style);
  });
  const start = () => {
    look.start(async (style, run) => {
      const { promise, resolve, reject } = Promise.withResolvers<undefined>();
      builds.push({
        style,
        run,
        end: () => resolve(undefined),
        fail: () => reject(new Error("no pipeline")),
      });
      await promise;
    });
  };
  return { asked, look, coming, shown, builds, start };
}

test("under the load screen a style shows at once", () => {
  const s = setUp();
  s.asked.set({ style: "comic" });
  expect(s.look.get().style).toBe("comic");
  expect(s.look.pending()).toBe(false);
  expect(s.coming).toEqual([]);
});

test("a chosen style shows once it is built, and says how far it is", async () => {
  const s = setUp();
  s.start();
  s.asked.set({ style: "paper" });
  expect(s.look.get().style).toBe("pastel");
  expect(s.look.pending()).toBe(true);
  s.builds[0]?.run.onProgress(0.5);
  // the rest of the look does not wait for it
  s.asked.set({ fogAmount: 1 });
  expect(s.look.get()).toMatchObject({ style: "pastel", fogAmount: 1 });
  expect(s.builds).toHaveLength(1);
  s.builds[0]?.end();
  await settle();
  expect(s.look.get()).toMatchObject({ style: "paper", fogAmount: 1 });
  expect(s.look.pending()).toBe(false);
  expect(s.shown.at(-1)).toBe("paper");
  expect(s.coming).toEqual([
    { style: "paper", share: 0 },
    { style: "paper", share: 0.5 },
    null,
  ]);
});

test("the latest choice wins, whichever is built first", async () => {
  const s = setUp();
  s.start();
  s.asked.set({ style: "paper" });
  s.asked.set({ style: "comic" });
  expect(s.builds[0]?.run.signal.aborted).toBe(true);
  s.builds[0]?.end();
  await settle();
  expect(s.look.get().style).toBe("pastel");
  s.builds[1]?.end();
  await settle();
  expect(s.look.get().style).toBe("comic");
  expect(s.shown).not.toContain("paper");
});

test("back to the style that shows, nothing is built or waited for", async () => {
  const s = setUp();
  s.start();
  s.asked.set({ style: "paper" });
  s.asked.set({ style: "pastel" });
  expect(s.look.pending()).toBe(false);
  expect(s.builds).toHaveLength(1);
  s.builds[0]?.end();
  await settle();
  expect(s.look.get().style).toBe("pastel");
  expect(s.coming.at(-1)).toBeNull();
});

test("a style whose build fails shows all the same", async () => {
  const s = setUp();
  s.start();
  s.asked.set({ style: "noir" });
  s.builds[0]?.fail();
  await settle();
  expect(s.look.get().style).toBe("noir");
  expect(s.look.pending()).toBe(false);
});
