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
    }
  | {
      readonly kind: "add_bullet";
      readonly entry: EntryId;
      /**
       * Which bullet of the entry, from 0, the new one goes before, as the CV had them before any
       * change. The number of its bullets puts the new one last.
       */
      readonly before: number;
      readonly text: string;
      readonly cites: readonly EntryId[];
    }
  | {
      readonly kind: "remove_bullet";
      readonly entry: EntryId;
      /** Which bullet of the entry, from 0, as the CV had it before any change. */
      readonly bullet: number;
      readonly cites: readonly EntryId[];
    };

/** A patch to the bullets of one entry. */
type BulletPatch = Extract<Patch, { readonly entry: EntryId }>;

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
  | "no_such_place"
  | "skills_changed"
  | "empty_text"
  | "conflicts";

/** A patch that passed the checks, with its place in the list the agent proposed. */
export interface Accepted {
  readonly index: number;
  readonly patch: Patch;
}

export interface Checked {
  readonly accepted: readonly Accepted[];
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

/** Why the CV has no place for a bullet's patch, or nothing when it has. */
function misplaced(cv: TailorableCv, patch: BulletPatch): Rejection | undefined {
  if (patch.kind !== "add_bullet")
    return bulletOf(cv, patch.entry, patch.bullet) === undefined ? "no_such_bullet" : undefined;
  const count = cv.entries.find((shown) => shown.id === patch.entry)?.bullets.length ?? -1;
  const { before } = patch;
  return Number.isInteger(before) && before >= 0 && before <= count ? undefined : "no_such_place";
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
  if (patch.kind !== "remove_bullet" && patch.text.trim() === "") return "empty_text";
  if (patch.kind === "replace_summary") return undefined;
  // A bullet cites its own entry, so the card names the entry it stands under among its sources.
  if (!patch.cites.includes(patch.entry)) return "cites_other_entry";
  return misplaced(cv, patch);
}

/**
 * The one place in the CV a patch changes. Two patches to one place cannot both be kept. Added
 * bullets take no place from each other, so `index` tells them apart.
 */
function placeOf(patch: Patch, index: number): string {
  if (patch.kind === "add_bullet") return `place ${patch.before} of entry ${patch.entry}, ${index}`;
  if ("entry" in patch) return `bullet ${patch.bullet} of entry ${patch.entry}`;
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
    const place = placeOf(patch, index);
    const reason = rejection(cv, citable, patch) ?? (taken.has(place) ? "conflicts" : undefined);
    if (reason === undefined) {
      taken.add(place);
      accepted.push({ index, patch });
    } else rejected.push({ index, patch, reason });
  }
  return { accepted, rejected };
}

/** How many lines of the entry had a line's words. Two lines with the same words are twins. */
interface Copies {
  readonly copies?: number;
}

/**
 * A kept patch with what it changes, as the CV had it when proposed: the summary or the words of
 * its line in `line`, or the skills in `was`. An added line holds those of the line it goes
 * before, or null for the entry's end. An older one holds none.
 */
export type BoundPatch =
  | (Extract<Patch, { readonly kind: "replace_summary" }> & { readonly line?: string })
  | (Extract<Patch, { readonly kind: "reorder_skills" }> & { readonly was?: readonly string[] })
  | (Exclude<BulletPatch, { readonly kind: "add_bullet" }> & { readonly line?: string } & Copies)
  | (Extract<Patch, { readonly kind: "add_bullet" }> & { readonly line?: string | null } & Copies);

const sameWords = (one: string, other: string): boolean => one.trim() === other.trim();

const sameOrder = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((name, at) => name === other[at]);

const copiesOf = (cv: TailorableCv, entry: EntryId, line: string): number =>
  (cv.entries.find((shown) => shown.id === entry)?.bullets ?? []).filter((bullet) =>
    sameWords(bullet, line),
  ).length;

const placeIn = (patch: BulletPatch): number =>
  patch.kind === "add_bullet" ? patch.before : patch.bullet;

/** Each of `patches`, which `checkPatches` accepted for `cv`, with what it changes there. */
export function bound(cv: TailorableCv, patches: readonly Patch[]): BoundPatch[] {
  return patches.map((patch, index): BoundPatch => {
    if (patch.kind === "replace_summary") return { ...patch, line: cv.summary };
    if (patch.kind === "reorder_skills") return { ...patch, was: cv.skills };
    const line = bulletOf(cv, patch.entry, placeIn(patch));
    if (line !== undefined) return { ...patch, line, copies: copiesOf(cv, patch.entry, line) };
    if (patch.kind === "add_bullet") return { ...patch, line: null };
    throw new Error(`The CV has no ${placeOf(patch, index)}.`);
  });
}

/**
 * Whether what `patch` changes is still as it was: the summary's words, the skills' order, or the
 * words of its line and how many lines of the entry have them, as the form cannot tell which twin
 * the person deleted. Space around a line is not its words.
 */
function unmoved(cv: TailorableCv, patch: BoundPatch): boolean {
  if (patch.kind === "reorder_skills")
    return patch.was === undefined || sameOrder(patch.was, cv.skills);
  if (patch.line === undefined) return true;
  if (patch.kind === "replace_summary") return sameWords(patch.line, cv.summary);
  const now = bulletOf(cv, patch.entry, placeIn(patch));
  if (patch.line === null || now === undefined) return patch.line === null && now === undefined;
  if (!sameWords(now, patch.line)) return false;
  return patch.copies === undefined || patch.copies === copiesOf(cv, patch.entry, patch.line);
}

/**
 * The kept patches that still fit `cv`, which the person may have changed since: each passes the
 * checks and names a line with the words it had. The owner chose on 2026-12-08 that a change
 * whose line was edited or moved, or gained or lost a twin, is dropped. The rest keep their places.
 */
export function fitting(
  cv: TailorableCv,
  citable: ReadonlySet<EntryId>,
  patches: readonly BoundPatch[],
): Accepted[] {
  const moved = new Set(patches.flatMap((patch, at) => (unmoved(cv, patch) ? [] : [at])));
  return checkPatches(cv, citable, patches).accepted.filter(({ index }) => !moved.has(index));
}

/** A line of an entry under a tailoring's changes, with the change that wrote, added or removed it. */
export interface ChangedLine {
  /** The line as it stands, or the line that goes for a removed one. */
  readonly text: string;
  /** The line a rewritten one replaces. */
  readonly was?: string;
  readonly change?: Accepted & { readonly kind: "added" | "removed" | "rewritten" };
}

/**
 * The lines of `entry` under `changes`, each of which names its line as the CV had it before any
 * change. A removed line stays in its place, marked. Lines added at one place stand in the order
 * of `changes`.
 */
export function changedLines(entry: CvEntry, changes: readonly Accepted[]): ChangedLine[] {
  const added = (before: number): ChangedLine[] =>
    changes.flatMap(({ index, patch }) =>
      patch.kind === "add_bullet" && patch.entry === entry.id && patch.before === before
        ? [{ text: patch.text, change: { index, patch, kind: "added" } }]
        : [],
    );
  const kept = (was: string, at: number): ChangedLine => {
    for (const { index, patch } of changes) {
      if (!("entry" in patch) || patch.entry !== entry.id || patch.kind === "add_bullet") continue;
      if (patch.bullet !== at) continue;
      return patch.kind === "remove_bullet"
        ? { text: was, change: { index, patch, kind: "removed" } }
        : { text: patch.text, was, change: { index, patch, kind: "rewritten" } };
    }
    return { text: was };
  };
  return [
    ...entry.bullets.flatMap((was, at) => [...added(at), kept(was, at)]),
    ...added(entry.bullets.length),
  ];
}

/**
 * The CV with the patches the person kept, each checked by `checkPatches`. Each names its place as
 * the CV had it before any change, so any of them apply together.
 */
export function applyPatches<Cv extends TailorableCv>(cv: Cv, kept: readonly Patch[]): Cv {
  let tailored: Cv = cv;
  const changes: Accepted[] = [];
  for (const [index, patch] of kept.entries()) {
    if (patch.kind === "replace_summary") tailored = { ...tailored, summary: patch.text };
    else if (patch.kind === "reorder_skills") tailored = { ...tailored, skills: patch.skills };
    else if (misplaced(cv, patch) === undefined) changes.push({ index, patch });
    else throw new Error(`The CV has no ${placeOf(patch, index).replace(/, \d+$/, "")}.`);
  }
  const entries = cv.entries.map((entry) => ({
    ...entry,
    bullets: changedLines(entry, changes).flatMap((line) =>
      line.change?.kind === "removed" ? [] : [line.text],
    ),
  }));
  return { ...tailored, entries };
}
