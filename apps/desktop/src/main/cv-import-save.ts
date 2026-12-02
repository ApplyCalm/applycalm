// Saves what the person kept of a CV import, in one transaction: the profile's contact facts, the
// new jobs and entries, and one CV for each file (ARCHITECTURE §7, step 1). Nothing the person did
// not see in the review is saved, and nothing My profile holds is saved twice.
import { addCv } from "@applycalm/core/cvs";
import {
  addEntry,
  type Entry,
  listEntries,
  loadProfile,
  type Profile,
  saveProfile,
  type StoredEntry,
  type StoredProfile,
} from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { ImportSave } from "../shared/import-review.ts";
import { reviewOf } from "./cv-import-review.ts";

/** The page sent a choice, an entry or a file the review did not offer. Nothing is saved. */
export class ChoiceRefused extends Data.TaggedError("ChoiceRefused")<{ readonly what: string }> {}

/** No file and no profile gives the person's name, which every CV starts with. */
export class NoName extends Data.TaggedError("NoName")<{}> {}

const TEMPLATE = "clean-classic";
const same = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const keyOf = (found: { type: string; org: string; title: string }) =>
  `${found.type}\n${same(found.org)}\n${same(found.title)}`;

/** Fails unless every choice, entry and file in `input` is one the review offered. */
function check(input: ImportSave, proposal: ImportProposal, offered: ReturnType<typeof reviewOf>) {
  for (const [field, value] of Object.entries(input.contact)) {
    const choice = offered.contact.find((fact) => fact.field === field);
    if (choice === undefined || !choice.choices.includes(value))
      return Effect.fail(new ChoiceRefused({ what: field }));
  }
  const shown = new Set(offered.groups.flatMap((group) => group.entries.map((found) => found.id)));
  const unshown = input.keep.find((id) => !shown.has(id));
  if (unshown !== undefined) return Effect.fail(new ChoiceRefused({ what: unshown }));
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
    chosen[field] ??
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

/** Saves each new job, then each kept entry under its job, and answers every agent id's row. */
const saveEntries = (proposal: ImportProposal, keep: ImportSave["keep"], held: StoredEntry[]) =>
  Effect.gen(function* () {
    const ids = new Map<string, number>();
    const heldId = new Map(held.map((found) => [keyOf(found), found.id]));
    const roleAt = new Map<string, number>();
    for (const found of held) if (found.type === "role") roleAt.set(same(found.org), found.id);
    for (const found of proposal.entries) {
      const before = heldId.get(keyOf(found));
      if (before !== undefined) ids.set(found.id, before);
      if (found.type !== "role") continue;
      const id = before ?? (yield* addEntry(asEntry(found, null)));
      ids.set(found.id, id);
      roleAt.set(same(found.org), id);
    }
    for (const found of proposal.entries) {
      if (found.type === "role" || ids.has(found.id) || !keep.includes(found.id)) continue;
      ids.set(found.id, yield* addEntry(asEntry(found, roleAt.get(same(found.org)) ?? null)));
    }
    return ids;
  });

/** Saves what the person kept of `proposal`, or nothing at all when any part is refused. */
export const saveImport = (proposal: ImportProposal, input: ImportSave) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        const before = yield* loadProfile;
        const held = yield* listEntries;
        yield* check(input, proposal, reviewOf(proposal, before, held));
        yield* saveProfile(yield* mergedProfile(before, proposal, input.contact));
        const ids = yield* saveEntries(proposal, input.keep, held);
        for (const kept of input.cvs) {
          const read = proposal.cvs.find((cv) => cv.file === kept.file);
          if (read === undefined) continue;
          const entryIds = read.entryIds.flatMap((id) => ids.get(id) ?? []);
          const { language, summary } = read;
          yield* addCv({ ...kept, language, summary, entryIds, template: TEMPLATE });
        }
      }),
    );
  });
