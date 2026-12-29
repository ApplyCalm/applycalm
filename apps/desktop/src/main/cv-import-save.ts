// Saves what the person kept of a CV import, in one transaction: the profile's contact facts, the
// new jobs and entries, and one CV for each file (ARCHITECTURE §7, step 1). Nothing the person did
// not see in the review is saved, and nothing My profile holds is saved twice.
import {
  type GivenCvFile,
  keepOriginal,
  saveFilledProfile,
  sendOriginal,
  withOriginals,
} from "@applycalm/core/cv-originals";
import { addCv, listCvs, updateCv } from "@applycalm/core/cvs";
import {
  addEntry,
  type Entry,
  listEntries,
  loadProfile,
  type Profile,
  type StoredEntry,
  type StoredProfile,
} from "@applycalm/core/profile";
import type {
  ImportProposal,
  ProposedCv,
  ProposedEntry,
} from "@applycalm/harness-bridge/tools/import";
import { Data, Effect } from "effect";
import { endsEarly, type ImportSave } from "../shared/import-review.ts";
import { heldAs, type ImportJob, jobsOf, same } from "./cv-import-jobs.ts";
import { joinedBy } from "./cv-given.ts";
import { CONTACT_FIELDS, type Given, reviewOf } from "./cv-import-review.ts";

/** The page sent a choice, an entry or a file the review did not offer. Nothing is saved. */
export class ChoiceRefused extends Data.TaggedError("ChoiceRefused")<{ readonly what: string }> {}

/** No file and no profile gives the person's name, which every CV starts with. */
export class NoName extends Data.TaggedError("NoName")<{}> {}

const TEMPLATE = "clean-classic";

/** The entries of what is saved whose end the person has to give, a job with an entry kept too. */
function endsAsked({ groups }: ReturnType<typeof reviewOf>, keep: readonly string[]): string[] {
  return groups.flatMap(({ entries }) => {
    const kept = entries.some(({ id }) => keep.includes(id));
    return entries
      .filter((one) => one.askedEnd !== undefined)
      .filter(({ id, type }) => keep.includes(id) || (type === "role" && kept))
      .map(({ id }) => id);
  });
}

/** The id of an end `input` gives that the review can't take, or of one it lacks. */
function badEnd({ keep, ends = [] }: ImportSave, offered: ReturnType<typeof reviewOf>) {
  const asked = endsAsked(offered, keep);
  const entries = offered.groups.flatMap((group) => group.entries);
  const unfit = ends.find(({ id, end }) => {
    const entry = entries.find((one) => one.id === id);
    if (entry === undefined || !asked.includes(id)) return true;
    return end !== "now" && endsEarly(entry, end === "ended" ? (entry.askedEnd ?? "") : end);
  });
  return unfit?.id ?? asked.find((id) => !ends.some((end) => end.id === id));
}

/** Fails unless every choice, entry and file in `input` is one the review offered. */
function check(
  input: ImportSave,
  proposal: ImportProposal,
  offered: ReturnType<typeof reviewOf>,
): Effect.Effect<void, ChoiceRefused> {
  for (const [field, value] of Object.entries(input.contact)) {
    // With no name anywhere, the review asked the person to write one.
    if (field === "fullName" && offered.nameMissing && value.trim() !== "") continue;
    const choice = offered.contact.find((fact) => fact.field === field);
    if (choice === undefined || !choice.choices.includes(value))
      return Effect.fail(new ChoiceRefused({ what: field }));
  }
  const shown = new Set(offered.groups.flatMap((group) => group.entries.map((found) => found.id)));
  const unshown = input.keep.find((id) => !shown.has(id));
  if (unshown !== undefined) return Effect.fail(new ChoiceRefused({ what: unshown }));
  // An edit is of an entry the review showed and the person kept, and leaves it a name.
  const types = new Map(proposal.entries.map((found) => [found.id, found.type]));
  const badEdit = (input.edits ?? []).find(
    (edit) =>
      !input.keep.includes(edit.id) || (types.get(edit.id) !== "role" && edit.title.trim() === ""),
  );
  if (badEdit !== undefined) return Effect.fail(new ChoiceRefused({ what: badEdit.id }));
  const unended = badEnd(input, offered);
  if (unended !== undefined) return Effect.fail(new ChoiceRefused({ what: unended }));
  const files = new Set(proposal.cvs.map((cv) => cv.file));
  const unread = input.cvs.find((cv) => !files.has(cv.file));
  return unread === undefined ? Effect.void : Effect.fail(new ChoiceRefused({ what: unread.file }));
}

/** My profile with each contact fact the person chose, or the one it or a file already gives. */
function mergedProfile(
  before: StoredProfile | undefined,
  proposal: ImportProposal,
  chosen: ImportSave["contact"],
) {
  const given = (field: keyof ImportSave["contact"]) => {
    // The person left it out, which only the review of a CV built with the agent offers.
    if (chosen[field]?.trim() === "") return before?.[field] ?? null;
    return (
      chosen[field]?.trim() ??
      [before?.[field], ...proposal.cvs.map((cv) => cv.contact[field])].find((value) =>
        value?.trim(),
      ) ??
      null
    );
  };
  const fullName = given("fullName");
  if (fullName === null) return Effect.fail(new NoName());
  const links = [...(before?.links ?? []), ...proposal.cvs.flatMap((cv) => cv.contact.links)];
  const profile: Profile = {
    fullName,
    headline: before?.headline ?? null,
    notice: before?.notice ?? null,
    languages: before?.languages ?? [],
    email: given("email"),
    phone: given("phone"),
    location: given("location"),
    links: links.filter((link, at) => links.findIndex((l) => same(l) === same(link)) === at),
    workAuthorization: before?.workAuthorization ?? [],
    preferences: before?.preferences ?? {},
  };
  return Effect.succeed(profile);
}

/** The entry with its end as the person gave it, where they were asked for one. */
function ended(found: ProposedEntry, { ends }: ImportSave): ProposedEntry {
  const end = ends?.find(({ id }) => id === found.id)?.end;
  if (end === undefined || end === "ended") return found;
  return { ...found, endDate: end === "now" ? null : end };
}

const asEntry = (found: ProposedEntry, roleId: number | null): Entry => ({
  type: found.type,
  org: found.org.trim(),
  title: found.title.trim(),
  startDate: found.startDate,
  endDate: found.endDate,
  bullets: found.bullets,
  skills: found.skills,
  useInCvs: true,
  roleId,
});

/** The entry in the person's words where they edited it in the review. A job keeps its title. */
function edited(found: ProposedEntry, edits: ImportSave["edits"]): ProposedEntry {
  const edit = edits?.find((one) => one.id === found.id);
  if (edit === undefined) return found;
  const title = found.type === "role" ? found.title : edit.title;
  return { ...found, title, bullets: edit.bullets, skills: edit.skills };
}

/**
 * The row of a job: My profile's, or a new one, with its own details only if the person kept them. Of
 * a CV built `given` a page or answers, a job they left out is saved only for an entry kept under it.
 */
const jobRow = (job: ImportJob, input: ImportSave, given: boolean) =>
  Effect.gen(function* () {
    if (job.held !== undefined) return job.held.id;
    if (job.role === undefined) return null;
    const { keep, edits } = input;
    const own = keep.includes(job.role.id);
    if (given && !own && !job.entries.some(({ id }) => keep.includes(id))) return null;
    const kept = own ? edited(job.role, edits) : { ...job.role, bullets: [], skills: [] };
    return yield* addEntry(asEntry(ended(kept, input), null));
  });

/** Saves each job, then each kept entry under the job the review showed it under. */
const saveEntries = (
  proposal: ImportProposal,
  input: ImportSave,
  { held, given }: { readonly held: StoredEntry[]; readonly given: Given | undefined },
) =>
  Effect.gen(function* () {
    // Each agent id's row: My profile's own, or the one saved now.
    const ids = new Map<string, number>();
    for (const found of proposal.entries) {
      const before = heldAs(found, held);
      if (before !== undefined) ids.set(found.id, before.id);
    }
    for (const job of jobsOf(proposal.entries, held, given?.under)) {
      const roleId = yield* jobRow(job, input, given !== undefined);
      if (job.role !== undefined && roleId !== null) ids.set(job.role.id, roleId);
      // What a page or an answer adds to a job kept out of CVs stays out of them with it.
      const out = given !== undefined && job.held?.useInCvs === false;
      for (const found of job.entries.filter((entry) => input.keep.includes(entry.id))) {
        const entry = asEntry(ended(edited(found, input.edits), input), roleId);
        const id = yield* addEntry({ ...entry, useInCvs: !out });
        if (!out) ids.set(found.id, id);
      }
    }
    return ids;
  });

/** The files the run read, and the workspace that keeps the one each CV came from. */
export interface Originals {
  readonly folder: string;
  readonly files: readonly GivenCvFile[];
  /** What a CV built with the agent was made from, in the place of files. */
  readonly given?: Given | undefined;
}

/** Shows the new entries of `ids` at the end of CV `cv`, or nothing once the person removed it. */
const joinCv = (cv: number, ids: ReadonlyMap<string, number>, held: readonly StoredEntry[]) =>
  Effect.gen(function* () {
    const saved = (yield* listCvs).find(({ id }) => id === cv);
    if (saved === undefined) return [];
    const { id, lastUsedAt: _used, updatedAt: _updated, ...rest } = saved;
    const before = new Set([...rest.entryIds, ...held.map((entry) => entry.id)]);
    const added = [...new Set(ids.values())].filter((entry) => !before.has(entry));
    if (added.length > 0) yield* updateCv(id, { ...rest, entryIds: [...rest.entryIds, ...added] });
    return [id];
  });

/** Whether `read` says no contact fact other than the one `profile` holds, as an old phone. */
const saysHeld = (read: ProposedCv, profile: Profile) =>
  CONTACT_FIELDS.every((field) => {
    const said = read.contact[field]?.trim();
    return !said || same(said) === same(profile[field] ?? "");
  });

const wordsOf = (entry: ProposedEntry | StoredEntry) => [
  entry.org.trim(),
  entry.title.trim(),
  entry.startDate,
  entry.endDate,
  entry.bullets.join("\n"),
  entry.skills.join("\n"),
];

/** Whether `one` and `other` give an entry in the same words, dates and skills. */
const sameWords = (one: ProposedEntry, other: ProposedEntry | StoredEntry) => {
  const words = wordsOf(other);
  return wordsOf(one).every((word, at) => word === words[at]);
};

/** What the review offered, and what My profile holds before and after the save. */
interface Saving {
  readonly offered: ReturnType<typeof reviewOf>;
  readonly held: readonly StoredEntry[];
  readonly profile: Profile;
}

/**
 * Whether the CVs of ApplyCalm say `found` as its file does: as My profile holds it, or for a new
 * entry the review showed, as the person kept it.
 */
function saidAsFound(found: ProposedEntry, input: ImportSave, { offered, held }: Saving) {
  const before = heldAs(found, held);
  if (before !== undefined) return before.useInCvs && sameWords(found, before);
  const shown = offered.groups.some(({ entries }) => entries.some(({ id }) => id === found.id));
  if (!shown) return true;
  return input.keep.includes(found.id) && sameWords(found, edited(found, input.edits));
}

/**
 * The entries the file of `read` holds. An entry names its files and a CV its entries, and the
 * agent may have written only one of the two.
 */
const heldBy = (read: ProposedCv, { entries }: ImportProposal) =>
  entries.filter((entry) => read.entryIds.includes(entry.id) || entry.files.includes(read.file));

/**
 * Whether what is saved says all that the file of `read` says, in its words: its contact facts,
 * its title and each entry it holds. Then the file goes to employers.
 */
function leftAsRead(read: ProposedCv, input: ImportSave, found: ImportProposal, saving: Saving) {
  const kept = input.cvs.find((cv) => cv.file === read.file);
  if (kept?.title.trim() !== read.title.trim() || !saysHeld(read, saving.profile)) return false;
  return heldBy(read, found).every((entry) => saidAsFound(entry, input, saving));
}

/** Saves one CV of `proposal` with the entries it shows, and the file it came from. */
const saveCv = (
  read: ProposedCv,
  kept: ImportSave["cvs"][number],
  rows: { readonly ids: ReadonlyMap<string, number>; readonly keptOut: ReadonlySet<number> },
  original: {
    readonly folder: string;
    readonly file?: GivenCvFile;
    readonly holds: readonly ProposedEntry[];
    readonly goes: boolean;
  },
) =>
  Effect.gen(function* () {
    // A CV shows no entry My profile keeps out of CVs, and shows one the files name twice
    // once, where it first stands, as the owner chose on 2026-12-08.
    const named = new Set(read.entryIds.flatMap((id) => rows.ids.get(id) ?? []));
    const entryIds = [...named].filter((id) => !rows.keptOut.has(id));
    const { language, summary } = read;
    const id = yield* addCv({ ...kept, language, summary, entryIds, template: TEMPLATE });
    if (original.file === undefined) return id;
    const inFile = original.holds.flatMap((entry) => rows.ids.get(entry.id) ?? []);
    yield* keepOriginal(original.folder, id, original.file, [...new Set(inFile)]);
    if (!original.goes) yield* sendOriginal(id, false);
    return id;
  });

/**
 * Saves what the person kept of `proposal`, or nothing at all when any part is refused. Gives the
 * ids of the new CVs.
 */
export const saveImport = (proposal: ImportProposal, input: ImportSave, originals: Originals) =>
  withOriginals(
    originals.folder,
    Effect.gen(function* () {
      const before = yield* loadProfile;
      const held = yield* listEntries;
      const offered = reviewOf(proposal, before, held, originals.given);
      yield* check(input, proposal, offered);
      const profile = yield* mergedProfile(before, proposal, input.contact);
      yield* saveFilledProfile(profile);
      const { given } = originals;
      const ids = yield* saveEntries(proposal, input, { held, given });
      const joins = joinedBy(given?.source);
      if (joins !== undefined) return yield* joinCv(joins, ids, held);
      const keptOut = new Set(held.filter((row) => !row.useInCvs).map((row) => row.id));
      const saved: number[] = [];
      for (const kept of input.cvs) {
        const read = proposal.cvs.find((cv) => cv.file === kept.file);
        if (read === undefined) continue;
        const file = originals.files.find((one) => one.name === kept.file);
        const goes = leftAsRead(read, input, proposal, { offered, held, profile });
        const holds = heldBy(read, proposal);
        const own = { folder: originals.folder, goes, holds, ...(file && { file }) };
        saved.push(yield* saveCv(read, kept, { ids, keptOut }, own));
      }
      return saved;
    }),
  );
