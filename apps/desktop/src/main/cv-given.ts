// What a CV is built from beside files (ARCHITECTURE §7, step 1): the person's own page, as
// ApplyCalm read it, or their answers. The import sorts either as it sorts a file, and keeps of the
// agent's proposal only what the text says.
import type { StoredEntry } from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { answersTurn, pageTurn } from "@applycalm/harness-bridge/tools/cv-build-task";
import { startImportTools } from "@applycalm/harness-bridge/tools/server";
import { Schema } from "effect";
import { heldAs, same } from "./cv-import-jobs.ts";
import { onOneLine, type ToolTurn } from "./cv-import-run.ts";
import { onlySaid } from "./cv-said.ts";

const NamedText = Schema.Struct({ name: Schema.String, text: Schema.String });

/** The page or the answers, by the names the review shows them under. */
export const GivenTextSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("page"),
    name: Schema.String,
    /** The text of each site's page, by the site. */
    texts: Schema.Array(NamedText),
  }),
  Schema.Struct({
    kind: Schema.Literal("answers"),
    name: Schema.String,
    answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
    /** The CV they add to, or null when they make a new one. */
    joins: Schema.NullOr(Schema.Int),
  }),
]);
export type GivenText = typeof GivenTextSchema.Type;

export const isGiven = (source: { readonly kind: string }): source is GivenText =>
  source.kind === "page" || source.kind === "answers";

/** The CV `given` adds to, or undefined when it makes one. */
export const joinedBy = (given: GivenText | undefined): number | undefined =>
  given?.kind === "answers" ? (given.joins ?? undefined) : undefined;

const namesIn = (given: GivenText): readonly string[] =>
  given.kind === "page" ? given.texts.map(({ name }) => name) : [given.name];

/** The jobs the person has, without those they keep out of their CVs, which no agent hears of. */
const jobsIn = (stored: readonly StoredEntry[]) =>
  stored
    .filter(({ type, useInCvs }) => type === "role" && useInCvs)
    .map(({ org, title, startDate, endDate }) => ({ org, title, startDate, endDate }));

/** The turn that sorts `given`. Only the answers' turn hears which jobs the person has. */
export function givenTurn(
  given: GivenText,
  stored: readonly StoredEntry[],
): ToolTurn<ImportProposal> {
  const { name } = given;
  const words =
    given.kind === "page"
      ? pageTurn({ name, texts: given.texts })
      : answersTurn({ name, answers: given.answers, jobs: jobsIn(stored) });
  return {
    folder: "import-",
    words,
    tools: (keep) =>
      startImportTools({
        files: namesIn(given),
        propose: (proposal) => keep(onOneLine(proposal)),
      }),
  };
}

/** The proposal as one CV that shows every entry, whichever part the agent named it in. */
function asOneCv({ cvs, entries }: ImportProposal, name: string): ImportProposal {
  const [first, ...others] = cvs;
  if (first === undefined) return { cvs, entries };
  const named = [first, ...others].flatMap(({ entryIds }) => entryIds);
  const entryIds = [...new Set([...named, ...entries.map(({ id }) => id)])];
  return { cvs: [{ ...first, file: name, entryIds }], entries };
}

/** What the review of a CV built with the agent has to say beside its proposal. */
export const GivenNotesSchema = Schema.Struct({
  /** What the agent gave that the page or the answers don't say. */
  unsaid: Schema.Array(Schema.String),
  /** The end the agent gave of an entry, by its id, where the text writes none. */
  openEnds: Schema.Record(Schema.String, Schema.String),
  /** The job of My profile an entry adds lines to, by the entry's id. */
  under: Schema.Record(Schema.String, Schema.Int),
});
export type GivenNotes = typeof GivenNotesSchema.Type;

/** Gives each entry's addition to its job an id that no entry of `entries` has. */
function moreIds(entries: readonly ProposedEntry[]) {
  const taken = new Set(entries.map(({ id }) => id));
  return (id: string): string => {
    let more = `${id.slice(0, 50)}-more`;
    for (let at = 2; taken.has(more); at += 1) more = `${id.slice(0, 50)}-more-${at}`;
    taken.add(more);
    return more;
  };
}

/** What `given` holds that no line of `held` says, as the import tells one line from another. */
const newIn = (given: readonly string[], held: readonly string[]): string[] =>
  given.filter((one) => !held.some((line) => same(line) === same(one)));

/**
 * The job My profile holds that `entry` is, with the new lines the entry gives of it as an entry of
 * their own. The import adds nothing to a job that is there, so they would be lost otherwise.
 */
function underHeld(
  entry: ProposedEntry,
  stored: readonly StoredEntry[],
  moreOf: ReturnType<typeof moreIds>,
) {
  const held = entry.type === "role" ? heldAs(entry, stored) : undefined;
  if (held === undefined) return { entries: [entry], under: [] };
  const there = [held, ...stored.filter(({ roleId }) => roleId === held.id)];
  const lines = there.flatMap(({ bullets }) => bullets);
  const bullets = newIn(entry.bullets, lines);
  const skills = newIn(
    entry.skills,
    there.flatMap((one) => one.skills),
  );
  const job = { ...entry, bullets: [], skills: [] };
  if (bullets.length === 0 && skills.length === 0) return { entries: [job], under: [] };
  const id = moreOf(entry.id);
  // With skills alone it has the job's own title, which prints as no line (cv-printable.ts).
  const title = bullets[0]?.slice(0, 200) ?? held.title;
  const more: ProposedEntry = {
    ...job,
    id,
    title,
    bullets,
    skills,
    type: "achievement",
    startDate: null,
    endDate: null,
  };
  return { entries: [job, more], under: [[id, held.id] as const] };
}

/** A proposal with only what `given` says, and what the review says beside it. */
export interface GivenFound {
  readonly proposal: ImportProposal;
  readonly notes: GivenNotes;
}

const reaches = (proposal: ImportProposal): boolean => {
  const { email, phone, location } = proposal.cvs[0]?.contact ?? {};
  return [email, phone, location].some(Boolean);
};

/** What the review shows of `proposal`, or nothing when no part of it stands in `given`. */
export function foundIn(
  given: GivenText,
  proposal: ImportProposal,
  stored: readonly StoredEntry[],
): GivenFound | undefined {
  const texts =
    given.kind === "page"
      ? given.texts.map(({ text }) => text)
      : given.answers.map(({ answer }) => answer);
  const jobs = given.kind === "page" ? [] : jobsIn(stored);
  const said = onlySaid(asOneCv(proposal, given.name), { words: texts.join("\n"), jobs });
  const { cvs, entries } = said.proposal;
  if (entries.length === 0 && !(joinedBy(given) !== undefined && reaches(said.proposal)))
    return undefined;
  const moreOf = moreIds(entries);
  const placed = entries.map((entry) => underHeld(entry, stored, moreOf));
  const under = Object.fromEntries(placed.flatMap((one) => one.under));
  const all = placed.flatMap((one) => one.entries);
  // A job My profile holds has its own end.
  const held = new Set(entries.filter((one) => heldAs(one, stored)).map(({ id }) => id));
  const openEnds = Object.fromEntries(
    Object.entries(said.openEnds).filter(([id]) => !held.has(id)),
  );
  const idsOf = new Map(
    entries.map(({ id }, at) => [id, placed[at]?.entries.map((one) => one.id) ?? []]),
  );
  return {
    proposal: {
      cvs: cvs.map((cv) => ({ ...cv, entryIds: cv.entryIds.flatMap((id) => idsOf.get(id) ?? []) })),
      entries: all,
    },
    notes: { unsaid: said.unsaid, openEnds, under },
  };
}
