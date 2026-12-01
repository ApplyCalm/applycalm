// The changes an agent proposes to the chosen CV, and the checks they pass before the person sees
// them (ARCHITECTURE §7, step 3). A change that cites no entry of the profile is rejected.

/** The id of an entry of My profile, as the storage keeps it. */
export type EntryId = number;

export type Patch =
  | {
      readonly kind: "replace_summary";
      readonly text: string;
      readonly cites: readonly EntryId[];
    }
  | {
      readonly kind: "reorder_skills";
      /** The CV's skills, every one of them, in the new order. */
      readonly skills: readonly string[];
      readonly cites: readonly EntryId[];
    }
  | {
      readonly kind: "rewrite_bullet";
      readonly entry: EntryId;
      /** Which bullet of the entry, from 0, as the CV had it before any change. */
      readonly bullet: number;
      readonly text: string;
      readonly cites: readonly EntryId[];
    };

/** An entry the CV shows, and its lines. */
export interface CvEntry {
  readonly id: EntryId;
  readonly bullets: readonly string[];
}

/** The parts of a CV that a patch can change. */
export interface TailorableCv {
  readonly summary: string;
  readonly skills: readonly string[];
  readonly entries: readonly CvEntry[];
}

export type Rejection =
  | "no_citation"
  | "unknown_entry"
  | "cites_other_entry"
  | "no_such_bullet"
  | "skills_changed"
  | "empty_text"
  | "conflicts";

export interface Checked {
  /** By their place in the list the agent proposed. */
  readonly accepted: readonly { readonly index: number; readonly patch: Patch }[];
  readonly rejected: readonly {
    readonly index: number;
    readonly patch: Patch;
    readonly reason: Rejection;
  }[];
}

const bulletOf = (cv: TailorableCv, entry: EntryId, bullet: number): string | undefined =>
  Number.isInteger(bullet)
    ? cv.entries.find((shown) => shown.id === entry)?.bullets[bullet]
    : undefined;

const sorted = (names: readonly string[]): string[] => names.toSorted();

/** The same skills, each as often, in any order. Case counts, since the CV prints them as given. */
function sameSkills(cv: TailorableCv, skills: readonly string[]): boolean {
  const before = sorted(cv.skills);
  const after = sorted(skills);
  return before.length === after.length && before.every((name, at) => name === after[at]);
}

/** Why the patch is rejected on its own, or nothing when it may go to the person. */
function rejection(
  cv: TailorableCv,
  citable: ReadonlySet<EntryId>,
  patch: Patch,
): Rejection | undefined {
  if (patch.cites.length === 0) return "no_citation";
  if (!patch.cites.every((id) => citable.has(id))) return "unknown_entry";
  if (patch.kind === "reorder_skills")
    return sameSkills(cv, patch.skills) ? undefined : "skills_changed";
  if (patch.text.trim() === "") return "empty_text";
  if (patch.kind === "replace_summary") return undefined;
  // A bullet draws on its own entry, so one job's facts never land under another.
  if (!patch.cites.includes(patch.entry)) return "cites_other_entry";
  return bulletOf(cv, patch.entry, patch.bullet) === undefined ? "no_such_bullet" : undefined;
}

/** The one place in the CV a patch changes. Two patches to one place cannot both be kept. */
function placeOf(patch: Patch): string {
  if (patch.kind === "rewrite_bullet") return `bullet ${patch.bullet} of entry ${patch.entry}`;
  return patch.kind;
}

/**
 * Sorts the agent's patches into those the person may review and those rejected, with the reason.
 * `citable` holds the ids of the profile's entries a CV may draw on.
 */
export function checkPatches(
  cv: TailorableCv,
  citable: ReadonlySet<EntryId>,
  patches: readonly Patch[],
): Checked {
  const taken = new Set<string>();
  const accepted: Checked["accepted"][number][] = [];
  const rejected: Checked["rejected"][number][] = [];
  for (const [index, patch] of patches.entries()) {
    const reason =
      rejection(cv, citable, patch) ?? (taken.has(placeOf(patch)) ? "conflicts" : undefined);
    if (reason === undefined) {
      taken.add(placeOf(patch));
      accepted.push({ index, patch });
    } else rejected.push({ index, patch, reason });
  }
  return { accepted, rejected };
}

function rewriteBullet(cv: TailorableCv, entry: EntryId, bullet: number, text: string): CvEntry[] {
  if (bulletOf(cv, entry, bullet) === undefined)
    throw new Error(`The CV has no bullet ${bullet} of entry ${entry}.`);
  return cv.entries.map((shown) =>
    shown.id === entry ? { ...shown, bullets: shown.bullets.with(bullet, text) } : shown,
  );
}

/**
 * The CV with the patches the person kept, each checked by `checkPatches`. They change different
 * places, so any of them apply in any order.
 */
export function applyPatches<Cv extends TailorableCv>(cv: Cv, kept: readonly Patch[]): Cv {
  let tailored: Cv = cv;
  for (const patch of kept) {
    if (patch.kind === "replace_summary") tailored = { ...tailored, summary: patch.text };
    else if (patch.kind === "reorder_skills") tailored = { ...tailored, skills: patch.skills };
    else
      tailored = {
        ...tailored,
        entries: rewriteBullet(tailored, patch.entry, patch.bullet, patch.text),
      };
  }
  return tailored;
}
