/**
 * A landmark's question on its way into Frag die Stadt (ADR 0067): the
 * whole flag that was pressed, its white glass and its text, lifts off
 * its place and calmly morphs into the field at the screen's foot. The
 * field slides down out of its way and comes back up under it once the
 * flag has its shape; the flag's text then rises towards the caption,
 * where the question stands while the answer is written. The camera
 * flies to the place meanwhile. Each frame reads where the field stands
 * now, so the morph lands on it even when the stage moves while it runs.
 * A fixed copy of the flag moves; the flag itself waits hidden.
 */

/** How long the morph takes (ms); the field's slide each way and the
 *  hand-over. */
const MORPH_MS = 950;
const SLIDE_MS = 280;
const HANDOVER_MS = 380;
/** How high the morph arcs over a straight line at its middle (px). */
const ARC_PX = 36;
/** How far the field slides down out of the way (px). */
const SLIDE_PX = 72;

/** An animation's end; a cancelled one (the page gone) ends it too. */
async function settled(motion: Animation | undefined): Promise<void> {
  try {
    await motion?.finished;
  } catch {
    // cancelled: nothing left to wait for
  }
}

/** Calm in, calm out. */
const ease = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** A computed length in px ("12px", "0px 4px" takes its first). */
const px = (v: string): number =>
  Number(v.trim().split(" ")[0].replace("px", "")) || 0;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The page's field (`[data-ask-field]`), if it shows. */
const fieldOf = (): HTMLElement | null =>
  document.querySelector<HTMLElement>("[data-ask-field]");

/** Where the field stands without its slide (px). */
function restingRect(field: HTMLElement): DOMRect {
  const r = field.getBoundingClientRect();
  const [, y = "0"] = getComputedStyle(field).translate.split(" ");
  const slid = px(y);
  return new DOMRect(r.left, r.top - slid, r.width, r.height);
}

/** A fixed copy of the flag, its glass and its text. */
function ghostOf(flag: HTMLElement): HTMLElement {
  const look = getComputedStyle(flag);
  const ghost = document.createElement("div");
  ghost.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.textContent = flag.textContent;
  ghost.append(text);
  Object.assign(ghost.style, {
    position: "fixed",
    zIndex: "60",
    pointerEvents: "none",
    display: "flex",
    alignItems: "center",
    overflow: "hidden",
    whiteSpace: "nowrap",
    boxSizing: "border-box",
    background: look.backgroundColor,
    backdropFilter: look.backdropFilter,
    boxShadow: look.boxShadow,
    color: look.color,
    fontFamily: look.fontFamily,
    fontWeight: look.fontWeight,
  });
  return ghost;
}

/** Runs `step(t)` for t from 0 to 1 over `ms`, a frame at a time. */
async function frames(ms: number, step: (t: number) => void): Promise<void> {
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      const t = Math.min(Math.max((now - start) / ms, 0), 1);
      step(t);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });
}

/** Whether a morph runs: a second press meanwhile asks without one. */
let flying = false;

/** Morphs `flag` into the field; a page without one, a visitor who asks
 *  for less motion, or a press while another morph runs sees none. */
export async function flyIntoLine(flag: HTMLElement): Promise<void> {
  const field = fieldOf();
  if (
    flying ||
    !field ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  flying = true;
  try {
    await morph(flag, field);
  } finally {
    flying = false;
  }
}

async function morph(flag: HTMLElement, field: HTMLElement): Promise<void> {
  const from = flag.getBoundingClientRect();
  const look = getComputedStyle(flag);
  const fieldLook = getComputedStyle(field);
  const fromPad = px(look.paddingLeft);
  const toPad = px(fieldLook.paddingLeft);
  const fromSize = px(look.fontSize);
  const toRadius = px(fieldLook.borderTopLeftRadius);
  // the size the field's own text is set in
  const toSize = px(
    getComputedStyle(field.querySelector("input, textarea") ?? field).fontSize
  );
  const ghost = ghostOf(flag);
  document.body.append(ghost);
  flag.style.visibility = "hidden";
  // the field makes room: it slides down and fades while the flag comes
  const away = field.animate(
    [
      { translate: "0 0", opacity: 1 },
      { translate: `0 ${SLIDE_PX}px`, opacity: 0 },
    ],
    {
      duration: SLIDE_MS,
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      fill: "forwards",
    }
  );
  let to = restingRect(field);
  await frames(MORPH_MS, (raw) => {
    const t = ease(raw);
    // a field gone meanwhile (the stage closed): land where it stood
    if (field.isConnected) {
      to = restingRect(field);
    }
    const lift = Math.sin(Math.PI * t) * ARC_PX;
    Object.assign(ghost.style, {
      left: `${mix(from.left, to.left, t)}px`,
      top: `${mix(from.top, to.top, t) - lift}px`,
      width: `${mix(from.width, to.width, t)}px`,
      height: `${mix(from.height, to.height, t)}px`,
      borderRadius: `${mix(from.height / 2, toRadius, t)}px`,
      paddingLeft: `${mix(fromPad, toPad, t)}px`,
      fontSize: `${mix(fromSize, toSize, t)}px`,
    });
  });
  // the field comes back up under the flag's new shape, and the question
  // rises out of it towards the caption above
  away.cancel();
  const back = field.animate(
    [
      { translate: `0 ${SLIDE_PX}px`, opacity: 0 },
      { translate: "0 0", opacity: 1 },
    ],
    { duration: SLIDE_MS, easing: "cubic-bezier(0, 0, 0.2, 1)" }
  );
  const rise = ghost.firstElementChild?.animate(
    [
      { translate: "0 0", opacity: 1 },
      { translate: "0 -28px", opacity: 0 },
    ],
    { duration: HANDOVER_MS, easing: "ease-in", fill: "forwards" }
  );
  const melt = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: HANDOVER_MS,
    delay: SLIDE_MS / 2,
    fill: "forwards",
  });
  await Promise.all([settled(back), settled(melt), settled(rise)]);
  ghost.remove();
  flag.style.visibility = "";
}
