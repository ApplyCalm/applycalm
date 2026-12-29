// The tool through which the agent hands back what it found in the person's CV files (ARCHITECTURE
// §3.6, §7 Import). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Entry } from "@applycalm/core/profile";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

const ToolFailure = Schema.Struct({ message: Schema.String });

const text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const named = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
const atMost = <S extends Schema.Top>(item: S, max: number) =>
  Schema.Array(item).check(Schema.isMaxLength(max));

/** One entry of the profile, as the agent read it, with the files it was found in. */
export const ProposedEntry = Schema.Struct({
  /** The agent's own name for the entry, which a CV's list of entries points to. */
  id: named(64),
  type: Entry.fields.type,
  org: text(200),
  title: named(200),
  startDate: Entry.fields.startDate.annotate({
    description:
      "The year, or the year and month, the entry began, in the digits 0 to 9, as 2021 or 2021-03, even when the file writes ٢٠٢١. null when the file gives no start, as for a finished entry with one date, which goes in endDate.",
  }),
  endDate: Entry.fields.endDate.annotate({
    description:
      "The year, or the year and month, the entry ended, in the digits 0 to 9, as 2021 or 2021-03, even when the file writes ٢٠٢١. A finished entry with one date, such as a degree, a certificate, an award or a project, gives it here. null when the person still holds it, as when the file says now, present, since or حتى الآن, and when the file gives no date at all.",
  }),
  bullets: atMost(text(1000), 30),
  skills: atMost(text(100), 50),
  /** Two or more names when the agent merged one entry that several files share. */
  files: atMost(named(255), 10).check(Schema.isMinLength(1)),
});
export type ProposedEntry = typeof ProposedEntry.Type;

/** The contact facts one file gives, kept apart so the person chooses where two files differ. */
const ProposedContact = Schema.Struct({
  fullName: Schema.NullOr(text(200)),
  email: Schema.NullOr(text(320)),
  phone: Schema.NullOr(text(50)),
  location: Schema.NullOr(text(200)),
  links: atMost(text(500), 20),
});

/** One file, which becomes one of the person's CVs. */
export const ProposedCv = Schema.Struct({
  file: named(255),
  /** The language the file is written in, such as en or ar. */
  language: named(35),
  name: named(100),
  /** The line under the person's name. */
  title: text(200),
  summary: text(2000),
  contact: ProposedContact,
  /** The ids of the entries this file shows, in its order. */
  entryIds: atMost(named(64), 500),
});
export type ProposedCv = typeof ProposedCv.Type;

export const ImportProposal = Schema.Struct({
  cvs: atMost(ProposedCv, 10).check(Schema.isMinLength(1)),
  entries: atMost(ProposedEntry, 500),
});
export type ImportProposal = typeof ImportProposal.Type;

const ImportPropose = Tool.make("ac_profile_import_propose", {
  description:
    "Hand back what you found in the person's CV files: one CV for each file, named exactly as the run named it, and every entry the files hold. Copy each fact from the files, never add one. When two files hold the same entry, give it once and name both files. Nothing is saved: the person checks your proposal first. Call it once, and again only when it asks for a correction.",
  parameters: ImportProposal,
  success: Schema.Struct({ received: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const ImportToolkit = Toolkit.make(ImportPropose);

/** One import: the files ApplyCalm read, and where a checked proposal goes. */
export interface ImportRun {
  readonly files: readonly string[];
  /** Whether each file gives a CV, as the texts of one page together give one. */
  readonly cvEach?: boolean;
  /** Hears a proposal the run can use. One that comes after it takes its place. */
  readonly propose: (proposal: ImportProposal) => void;
}

function repeated(values: readonly string[]): string | undefined {
  return values.find((value, index) => values.indexOf(value) !== index);
}

/** What is wrong with the proposal for this run, in words the agent can act on, or nothing. */
export function problemOf(proposal: ImportProposal, files: readonly string[]): string | undefined {
  const ids = proposal.entries.map((entry) => entry.id);
  const cited = [...proposal.cvs.map((cv) => cv.file), ...proposal.entries.flatMap((e) => e.files)];
  const unread = cited.find((file) => !files.includes(file));
  if (unread !== undefined) return `This run read no file named "${unread}".`;
  const twice = repeated(proposal.cvs.map((cv) => cv.file));
  if (twice !== undefined) return `The file "${twice}" has two CVs. Give each file one.`;
  const sameId = repeated(ids);
  if (sameId !== undefined) return `Two entries have the id "${sameId}". Give each its own.`;
  const unknown = proposal.cvs.flatMap((cv) => cv.entryIds).find((id) => !ids.includes(id));
  if (unknown !== undefined) return `A CV lists the entry "${unknown}", which is not in entries.`;
  return undefined;
}

/** Names as the agent was given them, so that a quote in one ends nothing. */
const quoted = (names: readonly string[]): string =>
  names.map((name) => JSON.stringify(name)).join(", ");

const isSame = (one: ProposedEntry, other: ProposedEntry): boolean =>
  one.id === other.id ||
  (one.type === other.type &&
    one.org.toLowerCase() === other.org.toLowerCase() &&
    one.title.toLowerCase() === other.title.toLowerCase() &&
    one.startDate === other.startDate);

/** The files `later` gives no CV, and the entries it lost, or no longer lists for their file. */
function lostFrom(earlier: ImportProposal, later: ImportProposal): readonly string[] {
  const cvOf = new Map(later.cvs.map((cv) => [cv.file, cv.entryIds]));
  const entries = earlier.entries.filter((entry) => {
    const now = later.entries.filter((one) => isSame(entry, one)).map(({ id }) => id);
    const files = earlier.cvs.filter(({ entryIds }) => entryIds.includes(entry.id));
    return (
      now.length === 0 || files.some(({ file }) => !cvOf.get(file)?.some((id) => now.includes(id)))
    );
  });
  const files = earlier.cvs.map(({ file }) => file).filter((file) => !cvOf.has(file));
  return [...files, ...entries.map(({ id }) => id)];
}

const WHOLE = "Send the whole proposal again, with every CV and entry, as it replaces this one.";

/**
 * The handler, for one run. A second proposal after one was taken is refused. One that leaves a file
 * out is asked for again once, and stands until one comes that has all its CVs and entries.
 */
export function importHandlers(run: ImportRun) {
  let taken = false;
  let stands: ImportProposal | undefined;
  return ImportToolkit.toLayer({
    ac_profile_import_propose: (proposal) => {
      if (taken) return Effect.fail({ message: "This run already has a proposal." });
      const problem = problemOf(proposal, run.files);
      if (problem !== undefined) return Effect.fail({ message: problem });
      const lost = stands === undefined ? [] : lostFrom(stands, proposal);
      if (lost.length > 0)
        return Effect.fail({
          message: `This lost what you gave before: ${quoted(lost)}. ${WHOLE}`,
        });
      const asks = run.cvEach === true && stands === undefined;
      const files = asks ? run.files : [];
      const missed = files.filter((file) => !proposal.cvs.some((cv) => cv.file === file));
      run.propose(proposal);
      stands = proposal;
      if (missed.length > 0)
        return Effect.fail({
          message: `No CV for ${quoted(missed)}. ${WHOLE} Leave these files out again only if they hold no CV.`,
        });
      taken = true;
      return Effect.succeed({ received: true as const });
    },
  });
}
