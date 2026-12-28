// Keeps of an agent's proposal only what the text it read says (ARCHITECTURE §7, step 1), so a CV
// built from a page or from answers holds nothing the agent made up.
import { says } from "@applycalm/browser-engine/listed-page";
import type {
  ImportProposal,
  ProposedCv,
  ProposedEntry,
} from "@applycalm/harness-bridge/tools/import";
import { same } from "./cv-import-jobs.ts";

interface Said {
  /** The text itself. */
  readonly words: string;
  /** Names that count as said too, as those of the jobs an answer adds to. */
  readonly known: readonly string[];
}

const ZEROS = ["٠", "۰", "०"].map((zero) => zero.codePointAt(0) ?? 0);

/** The text with every digit as 0 to 9, as a proposal writes its dates. */
const plainDigits = (text: string): string =>
  text.replaceAll(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    const zero = ZEROS.find((from) => code >= from && code < from + 10);
    return zero === undefined ? digit : String(code - zero);
  });

/** The names of a month, whole and short, in `languages`. */
function monthNames(month: number, languages: readonly string[]): string[] {
  const day = new Date(Date.UTC(2021, month - 1, 15));
  return Intl.DateTimeFormat.supportedLocalesOf([...languages]).flatMap((language) =>
    (["long", "short"] as const).map((style) =>
      new Intl.DateTimeFormat(language, { month: style, timeZone: "UTC" }).format(day),
    ),
  );
}

/** Whether `words` write the month of `year` as a number, as in 03/2021. */
const inNumbers = (words: string, year: string, month: string): boolean =>
  [...words.matchAll(/(?<!\d)(\d{1,4})\D(?=(\d{1,4})(?!\d))/gu)].some(([, one, other]) => {
    const pair = [Number(one), Number(other)];
    return pair.includes(Number(year)) && pair.includes(Number(month));
  });

const languagesOf = (language: string): string[] => {
  try {
    return [...new Set([...Intl.getCanonicalLocales(language), "en", "ar"])];
  } catch {
    // The agent names the language in any words, and these two are read in any case.
    return ["en", "ar"];
  }
};

/** Tells what the text says, and notes each part it doesn't. */
function reader({ words: text, known }: Said, language: string) {
  const words = plainDigits(text);
  const unsaid: string[] = [];
  const isSaid = (part: string) =>
    says(words, plainDigits(part)) || known.some((name) => same(name) === same(part));
  const holds = (part: string): boolean => {
    if (part.trim() === "" || isSaid(part)) return true;
    unsaid.push(part.trim());
    return false;
  };
  const languages = languagesOf(language);
  /** The date as far as the text writes it: with its month, its year alone or not at all. */
  const date = (given: string | null): string | null => {
    if (given === null) return null;
    const [year = "", month] = given.split("-");
    if (!says(words, year)) {
      unsaid.push(given);
      return null;
    }
    if (month === undefined) return year;
    const named = monthNames(Number(month), languages).some((name) => says(words, name));
    return named || inNumbers(words, year, month) ? given : year;
  };
  return { holds, date, unsaid };
}

type Reader = ReturnType<typeof reader>;

/** The entry as the text says it, or nothing without its name or, for a job, its employer. */
function entrySaid(entry: ProposedEntry, { holds, date }: Reader): ProposedEntry[] {
  const { title, org, bullets, skills } = entry;
  if (!holds(title) || title.trim() === "") return [];
  const atOrg = holds(org);
  if (!atOrg && entry.type === "role") return [];
  return [
    {
      ...entry,
      org: atOrg ? org : "",
      startDate: date(entry.startDate),
      endDate: date(entry.endDate),
      bullets: bullets.filter(holds),
      skills: skills.filter(holds),
    },
  ];
}

/** The CV as the text says it. Its name is only what the person calls it. */
function cvSaid(cv: ProposedCv, { holds }: Reader): ProposedCv {
  const fact = (value: string | null) => (value !== null && holds(value) ? value : null);
  const { fullName, email, phone, location } = cv.contact;
  return {
    ...cv,
    title: holds(cv.title) ? cv.title : "",
    summary: holds(cv.summary) ? cv.summary : "",
    contact: {
      fullName: fact(fullName),
      email: fact(email),
      phone: fact(phone),
      location: fact(location),
      // The review shows no link, so none is kept without the person's word.
      links: [],
    },
  };
}

/** `proposal` with only what `said` says, and each part that was left out. */
export function onlySaid(
  proposal: ImportProposal,
  said: Said,
): { readonly proposal: ImportProposal; readonly unsaid: readonly string[] } {
  const reads = reader(said, proposal.cvs[0]?.language ?? "en");
  const entries = proposal.entries.flatMap((entry) => entrySaid(entry, reads));
  const left = new Set(entries.map(({ id }) => id));
  const cvs = proposal.cvs.map((cv) => ({
    ...cvSaid(cv, reads),
    entryIds: cv.entryIds.filter((id) => left.has(id)),
  }));
  return { proposal: { cvs, entries }, unsaid: [...new Set(reads.unsaid)] };
}
