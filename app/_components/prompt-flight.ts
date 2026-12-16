/**
 * A landmark's question on its way into Frag die Stadt (ADR 0067): the
 * flag that was pressed lifts off its place and glides into the line at
 * the screen's foot, losing its glass on the way, and stays there as the
 * question's text until the conversation stands in the line's place.
 * One moment, no wait seen: the camera flies to the place meanwhile.
 */

/** How long the glide takes (ms). */
const GLIDE_MS = 520;
/** How long the landed question stays at most (ms), waiting for the
 *  conversation to take its place. */
const HOLD_MS = 4000;
/** How long it fades once the conversation stands (ms). */
const FADE_MS = 260;
/** Where the question's text starts in the line: after its icon (px). */
const TEXT_INSET = 34;

/** Waits until `ready()` holds or `ms` passed, a frame at a time. */
async function until(ready: () => boolean, ms: number): Promise<void> {
  const end = performance.now() + ms;
  await new Promise<void>((resolve) => {
    const look = () => {
      if (ready() || performance.now() > end) {
        resolve();
        return;
      }
      requestAnimationFrame(look);
    };
    look();
  });
}

/** An animation's end; a cancelled one (the page gone) ends it too. */
async function settled(motion: Animation): Promise<void> {
  try {
    await motion.finished;
  } catch {
    // cancelled: nothing left to wait for
  }
}

/** Lets `flag` glide into the line (`[data-testid=ask-launcher]`); a
 *  page without one, or a visitor who asks for less motion, sees none. */
export async function flyIntoLine(flag: HTMLElement): Promise<void> {
  const line = document.querySelector<HTMLElement>(
    "[data-testid=ask-launcher]"
  );
  if (!line || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  const from = flag.getBoundingClientRect();
  const to = line.getBoundingClientRect();
  const ghost = flag.cloneNode(true) as HTMLElement;
  // the flag's point and its place on the canvas stay behind
  ghost.className = ghost.className
    .split(" ")
    .filter((c) => !(c.startsWith("after:") || c.includes("translate")))
    .join(" ");
  delete ghost.dataset.testid;
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${from.left}px`,
    top: `${from.top}px`,
    margin: "0",
    zIndex: "60",
    pointerEvents: "none",
    transition: "none",
  });
  document.body.append(ghost);
  flag.style.visibility = "hidden";
  const dx = to.left + TEXT_INSET - from.left;
  const dy = to.top + (to.height - from.height) / 2 - from.top;
  const glide = ghost.animate(
    [
      { transform: "translate(0, 0) scale(1)", fontSize: "12px" },
      {
        transform: `translate(${dx * 0.55}px, ${dy * 0.45 - 24}px) scale(1.04)`,
        offset: 0.5,
      },
      {
        transform: `translate(${dx}px, ${dy}px) scale(1)`,
        fontSize: "14px",
        backgroundColor: "transparent",
        boxShadow: "none",
        backdropFilter: "none",
      },
    ],
    {
      duration: GLIDE_MS,
      easing: "cubic-bezier(0.3, 0.7, 0.2, 1)",
      fill: "forwards",
    }
  );
  await settled(glide);
  await until(
    () => document.querySelector("[data-testid=ask-dock]") !== null,
    HOLD_MS
  );
  const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: FADE_MS,
    fill: "forwards",
  });
  await settled(fade);
  ghost.remove();
  flag.style.visibility = "";
}
