/**
 * A landmark's question on its way into Frag die Stadt (ADR 0067): the
 * whole flag that was pressed, its white glass and its text, lifts off
 * its place and morphs into the field at the screen's foot — growing to
 * the field's width and height and rounding to its shape while the text
 * settles where the field's own text starts — then melts into it. The
 * camera flies to the place meanwhile. A fixed copy of the flag moves;
 * the flag itself and the field stay where they are.
 */

/** How long the morph takes (ms), and the melt into the field after. */
const MORPH_MS = 560;
const MELT_MS = 220;
/** How high the morph arcs over a straight line at its middle (px). */
const ARC_PX = 28;

/** An animation's end; a cancelled one (the page gone) ends it too. */
async function settled(motion: Animation): Promise<void> {
  try {
    await motion.finished;
  } catch {
    // cancelled: nothing left to wait for
  }
}

/** A rectangle as the morph's place and size, lifted by `lift` px. */
const box = (r: DOMRect, lift = 0) => ({
  left: `${r.left}px`,
  top: `${r.top - lift}px`,
  width: `${r.width}px`,
  height: `${r.height}px`,
});

/** The page's field (`[data-ask-field]`), if it shows. */
const fieldOf = (): HTMLElement | null =>
  document.querySelector<HTMLElement>("[data-ask-field]");

/** Morphs `flag` into the field; a page without one, or a visitor who
 *  asks for less motion, sees none. */
export async function flyIntoLine(flag: HTMLElement): Promise<void> {
  const field = fieldOf();
  if (!field || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  const from = flag.getBoundingClientRect();
  const to = field.getBoundingClientRect();
  const ghost = document.createElement("div");
  ghost.setAttribute("aria-hidden", "true");
  ghost.textContent = flag.textContent;
  const look = getComputedStyle(flag);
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
  document.body.append(ghost);
  flag.style.visibility = "hidden";
  const mid = new DOMRect(
    (from.left + to.left) / 2,
    (from.top + to.top) / 2,
    (from.width + to.width) / 2,
    (from.height + to.height) / 2
  );
  const morph = ghost.animate(
    [
      {
        ...box(from),
        borderRadius: `${from.height / 2}px`,
        paddingLeft: look.paddingLeft,
        fontSize: look.fontSize,
      },
      { ...box(mid, ARC_PX), offset: 0.5 },
      {
        ...box(to),
        borderRadius: getComputedStyle(field).borderTopLeftRadius,
        paddingLeft: getComputedStyle(field).paddingLeft,
        fontSize: "14px",
      },
    ],
    {
      duration: MORPH_MS,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      fill: "forwards",
    }
  );
  await settled(morph);
  // the field answers the landing with a soft breath
  field.animate([{ scale: "1" }, { scale: "1.012" }, { scale: "1" }], {
    duration: 300,
    easing: "ease-out",
  });
  const melt = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: MELT_MS,
    fill: "forwards",
  });
  await settled(melt);
  ghost.remove();
  flag.style.visibility = "";
}
