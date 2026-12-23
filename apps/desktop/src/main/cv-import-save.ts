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
import { addCv } from "@applycalm/core/cvs";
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
import type { ImportSave } from "../shared/import-review.ts";
import { heldAs, type ImportJob, jobsOf, same } from "./cv-import-jobs.ts";
import { CONTACT_FIELDS, reviewOf } from "./cv-import-review.ts";

/** The page sent a choice, an entry or a file the review did not offer. Nothing is saved. */
export class ChoiceRefused extends Data.TaggedError("ChoiceRefused")<{ readonly what: string }> {}

/** No file and no profile gives the person's name, which every CV starts with. */
export class NoName extends Data.TaggedError("NoName")<{}> {}

const TEMPLATE = "clean-classic";

/** Fails unless every choice, entry and file in `input` is one the review offered. */
function check(input: ImportSave, proposal: ImportProposal, offered: ReturnType<typeof reviewOf>) {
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
  const given = (field: keyof ImportSave["contact"]) =>
    chosen[field]?.trim() ??
    [before?.[field], ...proposal.cvs.map((cv) => cv.contact[field])].find((value) =>
      value?.trim(),
    ) ??
    null;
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

/** The row of a job: My profile's, or a new one, with its own details only if the person kept them. */
const jobRow = (job: ImportJob, { keep, edits }: ImportSave) =>
  Effect.gen(function* () {
    if (job.held !== undefined) return job.held.id;
    if (job.role === undefined) return null;
    const kept = keep.includes(job.role.id)
      ? edited(job.role, edits)
      : { ...job.role, bullets: [], skills: [] };
    return yield* addEntry(asEntry(kept, null));
  });

/** Saves each job, then each kept entry under the job the review showed it under. */
const saveEntries = (proposal: ImportProposal, input: ImportSave, held: StoredEntry[]) =>
  Effect.gen(function* () {
    // Each agent id's row: My profile's own, or the one saved now.
    const ids = new Map<string, number>();
    for (const found of proposal.entries) {
      const before = heldAs(found, held);
      if (before !== undefined) ids.set(found.id, before.id);
    }
    for (const job of jobsOf(proposal.entries, held)) {
      const roleId = yield* jobRow(job, input);
      if (job.role !== undefined && roleId !== null) ids.set(job.role.id, roleId);
      for (const found of job.entries.filter((entry) => input.keep.includes(entry.id)))
        ids.set(found.id, yield* addEntry(asEntry(edited(found, input.edits), roleId)));
    }
    return ids;
  });

/** The files the run read, and the workspace that keeps the one each CV came from. */
export interface Originals {
  readonly folder: string;
  readonly files: readonly GivenCvFile[];
}

/** Whether `read` says no contact fact other than the one the person chose, as an old phone. */
const saysChosen = (read: ProposedCv, { contact }: ImportSave) =>
  CONTACT_FIELDS.every((field) => {
    const [said, chosen] = [read.contact[field]?.trim(), contact[field]];
    return !said || chosen === undefined || same(said) === same(chosen);
  });

/**
 * Whether the person left what `read` says as it is: its contact facts, its title, and each new
 * entry it shows, as it was found. Then its own file still says the same, and goes to employers.
 */
function leftAsRead(read: ProposedCv, input: ImportSave, offered: ReturnType<typeof reviewOf>) {
  const kept = input.cvs.find((cv) => cv.file === read.file);
  if (kept?.title.trim() !== read.title.trim() || !saysChosen(read, input)) return false;
  const shown = offered.groups.flatMap((group) => group.entries);
  return shown
    .filter((entry) => read.entryIds.includes(entry.id))
    .every((entry) => {
      const edit = input.edits?.find((one) => one.id === entry.id);
      const words = [entry.title, entry.text, entry.skills.join("\n")];
      const left = edit && [edit.title, edit.bullets.join("\n"), edit.skills.join("\n")];
      return (
        input.keep.includes(entry.id) && (left?.every((word, at) => word === words[at]) ?? true)
      );
    });
}

/** Saves one CV of `proposal` with the entries it shows, and the file it came from. */
const saveCv = (
  read: ProposedCv,
  kept: ImportSave["cvs"][number],
  rows: { readonly ids: ReadonlyMap<string, number>; readonly keptOut: ReadonlySet<number> },
  original: { readonly folder: string; readonly file?: GivenCvFile; readonly goes: boolean },
) =>
  Effect.gen(function* () {
    // A CV shows no entry My profile keeps out of CVs, and shows one the files name twice
    // once, where it first stands, as the owner chose on 2026-12-08.
    const named = [...new Set(read.entryIds.flatMap((id) => rows.ids.get(id) ?? []))];
    const entryIds = named.filter((id) => !rows.keptOut.has(id));
    const { language, summary } = read;
    const id = yield* addCv({ ...kept, language, summary, entryIds, template: TEMPLATE });
    if (original.file === undefined) return;
    yield* keepOriginal(original.folder, id, original.file);
    // The file shows an entry the person changed, or one My profile keeps out of CVs.
    if (!original.goes || entryIds.length < named.length) yield* sendOriginal(id, false);
  });

/** Saves what the person kept of `proposal`, or nothing at all when any part is refused. */
export const saveImport = (proposal: ImportProposal, input: ImportSave, originals: Originals) =>
  withOriginals(
    originals.folder,
    Effect.gen(function* () {
      const before = yield* loadProfile;
      const held = yield* listEntries;
      const offered = reviewOf(proposal, before, held);
      yield* check(input, proposal, offered);
      yield* saveFilledProfile(yield* mergedProfile(before, proposal, input.contact));
      const ids = yield* saveEntries(proposal, input, held);
      const keptOut = new Set(held.filter((row) => !row.useInCvs).map((row) => row.id));
      for (const kept of input.cvs) {
        const read = proposal.cvs.find((cv) => cv.file === kept.file);
        if (read === undefined) continue;
        const file = originals.files.find((one) => one.name === kept.file);
        const goes = leftAsRead(read, input, offered);
        const own = { folder: originals.folder, goes, ...(file && { file }) };
        yield* saveCv(read, kept, { ids, keptOut }, own);
      }
    }),
  );
