/**
 * The safety ladder: how much lighter a device's next page must be, kept
 * across visits (the browser side is app/_components/gpu-safety.ts). An
 * iPhone that lost its GPU booted the recovered page with the very budget
 * that had just failed — the same pixel ratio, shadow map and tile cache,
 * the memory governor back at its first step — and lost the GPU again
 * within a minute, at less memory than the first time, until the recovery
 * gave up.
 *
 * So every sign that a device ran out raises its level by one, kept in the
 * browser: a lost GPU that reloads the page, a previous page that died in
 * use (the crash trail offers it as a crash), a memory emergency in the
 * page (create-app.ts) — one level per incident: the loss or the death
 * that follows a page's own emergency is that emergency's end, not a
 * second sign (`raisedBy`). Each level is a lighter page: a lower
 * pixel-ratio cap, a smaller shadow map and tile cache (scene-profile.ts),
 * lower memory lines and a governor that starts — and stays — further
 * down (memory-governor.ts), no shadow-camera streaming from level 2 (on
 * a phone none at any level, `shadowTilesStream`), and
 * a recovered page that puts back the place and the time but neither the
 * picture style nor Modell from level 2. A level comes back down by
 * itself, one per three days since it was last raised, and the sidebar's
 * *Qualität* shows it and puts it back to 0 on request (a new page where
 * the player stood); `?safety=N` sets it for one page (QA) and stores
 * nothing. A frame that throws on a GPU
 * that still answers is a bug, not a sign (`frameLoss`).
 *
 * The caps on the automatic recovery (one reload per level) and where a
 * recovered page starts are lib/city/gpu-recovery.ts. Pure: the caller
 * hands it what was stored and the time. No THREE, no DOM.
 */

export type SafetyLevel = 0 | 1 | 2 | 3;

export const SAFETY_LEVELS: readonly SafetyLevel[] = [0, 1, 2, 3];

/** The lightest page there is: a loss there is no reason to reload. */
export const MAX_SAFETY: SafetyLevel = 3;

/** A level falls by one per this long since it was last raised. */
export const SAFETY_DECAY_MS = 3 * 24 * 60 * 60 * 1000;

/** What the browser keeps (one key, app/_components/gpu-safety.ts). */
export interface StoredSafety {
  level: SafetyLevel;
  /** when it was last raised (ms since the epoch) */
  raisedAt: number;
  /**
   * The start of the last crashed page's record that raised it: the same
   * record, seen again by a later page, raises nothing.
   */
  crash?: string;
  /**
   * The start of the record of the page that raised it in use (its memory
   * emergency, its lost GPU): that page raises nothing more for the same
   * incident, and its death, seen by the next page, raises nothing either.
   */
  raisedBy?: string;
}

/** The nearest level to `n`. */
export function clampSafety(n: number): SafetyLevel {
  const level = Math.min(MAX_SAFETY, Math.max(0, Math.round(n)));
  return level as SafetyLevel;
}

/** A stored record, or null for anything that is not one. */
export function parseStoredSafety(raw: string | null): StoredSafety | null {
  if (!raw) {
    return null;
  }
  try {
    const value = JSON.parse(raw) as Partial<StoredSafety> | null;
    if (
      typeof value?.level !== "number" ||
      !Number.isInteger(value.level) ||
      value.level < 0 ||
      value.level > MAX_SAFETY ||
      typeof value.raisedAt !== "number" ||
      !Number.isFinite(value.raisedAt)
    ) {
      return null;
    }
    const stored: StoredSafety = {
      level: value.level,
      raisedAt: value.raisedAt,
    };
    if (typeof value.crash === "string") {
      stored.crash = value.crash;
    }
    if (typeof value.raisedBy === "string") {
      stored.raisedBy = value.raisedBy;
    }
    return stored;
  } catch {
    return null;
  }
}

/** The stored level at `now`, one lower per SAFETY_DECAY_MS since raised. */
export function decayedSafety(
  stored: StoredSafety | null,
  now: number
): SafetyLevel {
  if (!stored) {
    return 0;
  }
  // A clock set back reads as no time passed, not as a level gained.
  const elapsed = Math.max(0, now - stored.raisedAt);
  return clampSafety(stored.level - Math.floor(elapsed / SAFETY_DECAY_MS));
}

/**
 * The record after a raise: one above the higher of what is stored (as it
 * stands now) and `from`, the level the page runs at — a page on a QA
 * override, or one whose stored level another tab raised meanwhile, still
 * ends up above itself. `by`, the raising page's record start, makes it a
 * raise in use, once per incident: when that page raised the stored level
 * itself (its memory emergency), its lost GPU only renews that raise — at
 * least a level above the page. Without `by` (a crashed previous page,
 * *Leichter weiter*) every raise adds a level.
 */
export function raisedSafety(
  stored: StoredSafety | null,
  from: SafetyLevel,
  now: number,
  by?: string
): StoredSafety {
  const decayed = decayedSafety(stored, now);
  const own = by !== undefined && stored?.raisedBy === by;
  const level = clampSafety(
    own ? Math.max(decayed, from + 1) : Math.max(decayed, from) + 1
  );
  const raised: StoredSafety = { level, raisedAt: now };
  if (stored?.crash !== undefined) {
    raised.crash = stored.crash;
  }
  if (by !== undefined) {
    raised.raisedBy = by;
  }
  return raised;
}

/**
 * The record after the player put the device back to full detail (the
 * sidebar's *Qualität*, quality-panel.tsx): level 0, with the counted crash
 * and the raising page kept — a record already counted stays counted, and
 * the death of a page that raised the level itself raises nothing on the
 * next load. The decay has nothing left to take.
 */
export function clearedSafety(stored: StoredSafety): StoredSafety {
  return { ...stored, level: 0 };
}

/** Where a device stands on the ladder, as the sidebar shows it. */
export interface SafetyStanding {
  /** the level this page runs at */
  level: SafetyLevel;
  /** set for this page by the address (`?safety=N`): nothing stored applies */
  pinned: boolean;
  /** the level the next page boots at, as stored now */
  next: SafetyLevel;
  /** when the stored level falls by one by itself (ms), null at 0 */
  fallsAt: number | null;
}

/**
 * Where a page at `level` stands: what the next page boots at (another tab
 * may have raised it meanwhile, or the decay lowered it) and when that
 * falls by a level. Pure.
 */
export function safetyStanding(
  level: SafetyLevel,
  stored: StoredSafety | null,
  override: SafetyLevel | null,
  now: number
): SafetyStanding {
  const next = decayedSafety(stored, now);
  const fallsAt =
    stored && next > 0
      ? stored.raisedAt +
        (Math.floor(Math.max(0, now - stored.raisedAt) / SAFETY_DECAY_MS) + 1) *
          SAFETY_DECAY_MS
      : null;
  return { level, pinned: override !== null, next, fallsAt };
}

/** `?safety=N` (0–3) for one page (QA), or null. Pure. */
export function safetyOverride(search: string): SafetyLevel | null {
  const raw = new URLSearchParams(search).get("safety");
  return raw !== null && /^[0-3]$/u.test(raw) ? clampSafety(Number(raw)) : null;
}

export interface SafetyInputs {
  /** what the browser kept, or null */
  stored: StoredSafety | null;
  /**
   * The start of the previous page's record when that page died in use
   * on WebGPU (the crash trail offers it as a crash), else null.
   */
  previousCrash: string | null;
  /** `?safety=N`, or null */
  override: SafetyLevel | null;
  now: number;
}

/**
 * The level a page boots at, and what to store for it (null: nothing). A
 * previous page that died in use raises the level once — the record's
 * start marks it counted — unless that page raised it itself before it
 * died (`raisedBy`: its memory emergency, the same incident). An override
 * is the level, and stores nothing.
 */
export function resolveSafety(inputs: SafetyInputs): {
  level: SafetyLevel;
  store: StoredSafety | null;
} {
  const { stored, previousCrash, override, now } = inputs;
  if (override !== null) {
    return { level: override, store: null };
  }
  if (previousCrash !== null && stored?.crash !== previousCrash) {
    if (stored?.raisedBy === previousCrash) {
      return {
        level: decayedSafety(stored, now),
        store: { ...stored, crash: previousCrash },
      };
    }
    const raised = { ...raisedSafety(stored, 0, now), crash: previousCrash };
    return { level: raised.level, store: raised };
  }
  return { level: decayedSafety(stored, now), store: null };
}

/**
 * Whether the sun's shadow camera streams tiles at a level, on a tier. On a
 * phone it never does, and on a desktop not from level 2: the tiles it
 * keeps loaded are tiles in use, which no step of the memory governor can
 * free, and on a phone the casters that matter stand on the tile the player
 * is on — loaded for the view anyway. The price: at a tile seam with the
 * sun behind the player, the neighbour's buildings cast no shadow into the
 * view until the view itself loads that tile.
 */
export function shadowTilesStream(
  level: SafetyLevel,
  tier: "desktop" | "mobile"
): boolean {
  return tier === "desktop" && level < 2;
}

/**
 * Whether a page at a level puts back the picture style (the recovery's
 * snapshot, the style the viewer last left) and Modell. From level 2 a
 * page starts in the default picture style and on foot or in the air: a
 * Comic page held 761 MB, a Modell view 699 MB, and putting them back
 * replays the load that took the GPU.
 */
export function restoresLook(level: SafetyLevel): boolean {
  return level < 2;
}

// --- how the GPU went: the page lifecycle's and the crash reports' kinds ---

/**
 * How the GPU went: `lost` — it failed in use (a device the browser
 * reports lost, a frame that threw for want of memory), which says the
 * page asked too much; `reclaimed` — iOS took it while the page was in the
 * background, which says nothing about the page; or `failed` — a frame
 * threw on a GPU that still answers, with no sign of memory running out:
 * a bug (a node build, three), which a lighter page would not cure.
 */
export type GpuLoss = "lost" | "reclaimed" | "failed";

/**
 * A page shown again after at least this long hidden may find its GPU
 * taken: iOS reclaims a background tab's GPU process, and the first frame
 * after it throws (create-app.ts's resume guard; the crash trail's
 * `resumedAt` and the reports' reclaims count the same).
 */
export const RESUME_AWAY_MS = 10_000;
/** A GPU that fails this soon after such a return was reclaimed. */
export const RESUME_WINDOW_MS = 5000;

/**
 * A loss the scene tells, as the page saw it. The scene hears of the
 * page's visibility by message (in a worker, ADR 0061), and a frame that
 * was under way when the page left fails before the scene reads that it
 * was away at all: it then calls a reclaim a loss in use, and the next
 * page a level lighter (Sentry CITY-WALK-6, 2026-12-16: a failed frame
 * 15 ms after 17 s hidden). The page knows: hidden now, or back from a
 * long absence within the window (`resumedS`, the crash trail's), the
 * GPU was reclaimed.
 */
export function lossSeenByPage(
  how: GpuLoss,
  page: { hidden: boolean; resumedS: number | undefined }
): GpuLoss {
  const justBack =
    page.resumedS !== undefined && page.resumedS * 1000 < RESUME_WINDOW_MS;
  return page.hidden || justBack ? "reclaimed" : how;
}

/** What else is known when a frame throws in use (`frameLoss`). */
export interface FrameSigns {
  /** the error is the GPU failing to give memory (gpu-allocation.ts) */
  allocation: boolean;
  /** the page had a memory emergency */
  emergency: boolean;
  /** whether the GPU still takes work (create-app's probe) */
  answers: () => boolean;
}

/**
 * How a frame that threw went, `how` being what the page's visibility
 * says (lost in use, or reclaimed): a loss in use is `failed` unless
 * something says the GPU ran out — an allocation error, an emergency
 * before it, or a GPU that no longer takes work. A bug would otherwise
 * lighten the device for days, a level per reload.
 */
export function frameLoss(how: GpuLoss, signs: FrameSigns): GpuLoss {
  if (how !== "lost" || signs.allocation || signs.emergency) {
    return how;
  }
  return signs.answers() ? "failed" : "lost";
}
