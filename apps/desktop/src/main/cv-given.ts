// What a CV is built from beside files (ARCHITECTURE §7, step 1): the person's own page, as
// ApplyCalm read it, or their answers. The import sorts either as it sorts a file, and keeps of the
// agent's proposal only what the text says.
import type { StoredEntry } from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import { answersTurn, pageTurn } from "@applycalm/harness-bridge/tools/cv-build-task";
import { startImportTools } from "@applycalm/harness-bridge/tools/server";
import { Schema } from "effect";
import { heldAs } from "./cv-import-jobs.ts";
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

const jobsIn = (stored: readonly StoredEntry[]) =>
  stored
    .filter(({ type }) => type === "role")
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

/**
 * A job My profile holds already, as entries under it: the import adds no line to a job that is
 * there, so what an answer says of one would be lost.
 */
function underHeld(entry: ProposedEntry, stored: readonly StoredEntry[]): ProposedEntry[] {
  if (entry.type !== "role" || heldAs(entry, stored) === undefined) return [entry];
  const [line] = entry.bullets;
  if (line === undefined && entry.skills.length === 0) return [];
  return [{ ...entry, type: "achievement", title: (line ?? entry.title).slice(0, 200) }];
}

/** A proposal, with what of it `given` doesn't say left out and named. */
export interface GivenFound {
  readonly proposal: ImportProposal;
  readonly unsaid: readonly string[];
}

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
  const known = jobs.flatMap(({ org, title }) => [org, title]);
  const said = onlySaid(asOneCv(proposal, given.name), { words: texts.join("\n"), known });
  const adds = joinedBy(given) !== undefined;
  const entries = adds
    ? said.proposal.entries.flatMap((entry) => underHeld(entry, stored))
    : said.proposal.entries;
  const contact = said.proposal.cvs[0]?.contact;
  const reaches = [contact?.email, contact?.phone, contact?.location].some(Boolean);
  if (entries.length === 0 && !(adds && reaches)) return undefined;
  return { proposal: { ...said.proposal, entries }, unsaid: said.unsaid };
}
