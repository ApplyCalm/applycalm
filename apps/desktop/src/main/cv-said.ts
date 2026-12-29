// Keeps of an agent's proposal only what the text it read says (ARCHITECTURE §7, step 1), so a CV
// built from a page or from answers holds nothing the agent made up.
import { says } from "@applycalm/browser-engine/listed-page";
import type {
  ImportProposal,
  ProposedCv,
  ProposedEntry,
} from "@applycalm/harness-bridge/tools/import";
import { endsEarly } from "../shared/import-review.ts";
import { datesIn } from "./cv-dates.ts";
import { same } from "./cv-import-jobs.ts";
import { plain, saysEmail, saysPhone, standsWhole } from "./cv-plain.ts";

interface Said {
  /** The text itself. */
  readonly words: string;
  /** The jobs an answer can add to. Their dates, and names as a title or employer, count as said. */
  readonly jobs: readonly Pick<ProposedEntry, "org" | "title" | "startDate" | "endDate">[];
}

// What changes what a word means: C++ and C#, $1.5M and $15M. A Latin word of a few letters is one
// too, as the C in C++ is no C.
const MARKED = /[+#%\d\p{Sc}]|^\.\p{L}|^\p{sc=Latin}{1,3}$/u;

/** The words of `part` that only count where the text writes them just so. */
const markedIn = (part: string): string[] =>
  plain(part)
    .split(/\s+/u)
    .map((word) => word.replaceAll(/^[^\p{L}\p{N}\p{Sc}+#.]+|[^\p{L}\p{N}\p{Sc}+#%]+$/gu, ""))
    .filter((word) => MARKED.test(word));

const MARKS = new RegExp(
  [
    // C++, C# and C++11, 500+, and then +50% and #1.
    /(?<=\p{L})[+#]+(?!\p{L})/u,
    /(?<=\p{N})[+#]+(?![\p{L}\p{N}])/u,
    /(?<![\p{L}\p{N}+#])[+#]+(?=\d)/u,
    // 1.5 and 1,500, 40% and $20.
    /(?<=\d)[.,](?=\d)/u,
    /(?<=\d)[%\p{Sc}]/u,
    /\p{Sc}(?=\d)/u,
    // .NET, also after the Arabic for "and", "in" or "for", but not the full stop of " .Trained".
    /(?:(?<![\p{L}\p{N}.])|(?<=(?<!\p{L})[وبل]))\.(?=\p{L}{1,4}(?!\p{L}))/u,
  ]
    .map(({ source }) => source)
    .join("|"),
  "gu",
);
const NAMES: Readonly<Record<string, string>> = { "+": "plus", "#": "sharp", ".": "dot" };
/** `mark` as a number in Mongolian digits, so no number of a CV can look the same. */
const inDigits = (mark: string): string =>
  String(mark.codePointAt(0))
    .padStart(5, "0")
    .replaceAll(/\d/g, (digit) => String.fromCodePoint(0x1810 + Number(digit)));

/**
 * `text` with those marks in digits beside a digit, and in letters beside a letter. `says` compares
 * letters and digits alone, and ends no word between two of a kind, so "C" is not found in "C++".
 */
const withMarks = (text: string): string =>
  text.replaceAll(MARKS, (marks: string, at: number) => {
    const [before, after] = [text.charAt(at - 1), text.charAt(at + marks.length)];
    const ofWord = /\p{L}/u.test(before) || !/\d/.test(before + after);
    return marks.replaceAll(/./gu, (mark) => (ofWord ? (NAMES[mark] ?? "") : inDigits(mark)));
  });

/** Tells what the text says, and notes each part it doesn't. */
function reader({ words: text, jobs }: Said, language: string) {
  const words = plain(text);
  const marked = withMarks(words);
  const known = jobs.flatMap(({ org, title }) => [org, title]);
  const unsaid: string[] = [];
  const openEnds: Record<string, string> = {};
  const isSaid = (part: string) =>
    says(marked, withMarks(plain(part))) &&
    markedIn(part).every((word) => standsWhole(words, word));
  const isKnown = (part: string) => known.some((name) => same(name) === same(part));
  const notes = (part: string, said: boolean): boolean => {
    if (!said) unsaid.push(part.trim());
    return said;
  };
  const written = datesIn(words, language);
  return {
    unsaid,
    openEnds,
    holds: (part: string) => part.trim() === "" || notes(part, isSaid(part)),
    /** A title or an employer, which an answer about a job the person has need not repeat. */
    names: (part: string) => part.trim() === "" || notes(part, isSaid(part) || isKnown(part)),
    email: (value: string) => notes(value, saysEmail(words, value)),
    phone: (value: string) => notes(value, saysPhone(words, value)),
    start: (given: string | null) => {
      if (given === null) return null;
      const date = written(given);
      notes(given, date !== undefined);
      return date ?? null;
    },
    /**
     * An end nobody wrote stays the agent's word until the person says how it stands: no end is now.
     * One before the start stays so too, as only the person knows which date is of something else.
     */
    end: (id: string, given: string | null, of: { from: string | null; known: boolean }) => {
      if (given === null) return null;
      const date = of.known ? given : written(given);
      if (date === undefined || endsEarly(of, date)) openEnds[id] = date ?? given;
      return date ?? given;
    },
  };
}

type Reader = ReturnType<typeof reader>;

/** The entry as the text says it, or nothing without its name or, for a job, its employer. */
function entrySaid(
  entry: ProposedEntry,
  { holds, names, start, end }: Reader,
  { jobs }: Said,
): ProposedEntry[] {
  const { id, title, org, bullets, skills } = entry;
  if (!names(title) || title.trim() === "") return [];
  const atOrg = names(org);
  if (!atOrg && entry.type === "role") return [];
  // The agent was told that job's dates to copy, so they are none of its own.
  const own = jobs.filter((job) => same(job.org) === same(org) && same(job.title) === same(title));
  const starts = own.some(({ startDate }) => startDate === entry.startDate);
  const ends = own.some(({ endDate }) => endDate === entry.endDate);
  const from = starts ? entry.startDate : start(entry.startDate);
  return [
    {
      ...entry,
      org: atOrg ? org : "",
      startDate: from,
      endDate: end(id, entry.endDate, { from, known: ends }),
      bullets: bullets.filter(holds),
      skills: skills.filter(holds),
    },
  ];
}

/** The CV as the text says it. Its name is only what the person calls it. */
function cvSaid(cv: ProposedCv, { holds, ...reads }: Reader): ProposedCv {
  const fact = (value: string | null, isSaid = holds) =>
    value !== null && value.trim() !== "" && isSaid(value) ? value : null;
  const { fullName, email, phone, location } = cv.contact;
  return {
    ...cv,
    title: reads.names(cv.title) ? cv.title : "",
    summary: holds(cv.summary) ? cv.summary : "",
    contact: {
      fullName: fact(fullName),
      email: fact(email, reads.email),
      phone: fact(phone, reads.phone),
      location: fact(location),
      // The review shows no link, so none is kept without the person's word.
      links: [],
    },
  };
}

export interface OnlySaid {
  readonly proposal: ImportProposal;
  /** Each part that was left out. */
  readonly unsaid: readonly string[];
  /** The end the agent gave of each entry, by its id, that the text doesn't write or has too early. */
  readonly openEnds: Readonly<Record<string, string>>;
}

/** `proposal` with only what `said` says. */
export function onlySaid(proposal: ImportProposal, said: Said): OnlySaid {
  const reads = reader(said, proposal.cvs[0]?.language ?? "en");
  const entries = proposal.entries.flatMap((entry) => entrySaid(entry, reads, said));
  const left = new Set(entries.map(({ id }) => id));
  const cvs = proposal.cvs.map((cv) => ({
    ...cvSaid(cv, reads),
    entryIds: cv.entryIds.filter((id) => left.has(id)),
  }));
  const openEnds = Object.fromEntries(
    Object.entries(reads.openEnds).filter(([id]) => left.has(id)),
  );
  return { proposal: { cvs, entries }, unsaid: [...new Set(reads.unsaid)], openEnds };
}
