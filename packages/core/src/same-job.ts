// Whether two postings are of one job, by the words their lists show (ARCHITECTURE §6.6). A list
// that says too little proves nothing, as a job hidden behind another one would be missed.

export interface NamedJob {
  readonly title: string;
  readonly company: string;
  readonly place: string;
}

// What stands after a company's name to say what kind of company it is. One site writes it and
// the next one does not.
const KINDS = new Set(
  "ab ag aps as bv co corp gmbh inc kg limited llc llp ltd nv oy plc pty sa sarl sas se sl spa srl"
    .split(" ")
    .concat("ug"),
);

// The note that a job is open to every gender, as "(m/w/d)", which some sites leave out.
const FOR_ALL = /[([]\s*\p{L}(?:\s*[/|*]\s*(?:\p{L}|div))+\s*[)\]]/giu;

/** The words of `text`, as "C++" and "C#" are two of them, without the marks over a letter. */
const wordsOf = (text: string): readonly string[] =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(FOR_ALL, " ")
    .replaceAll(/\p{M}|ـ/gu, "")
    .match(/[\p{L}\p{N}+#]+/gu) ?? [];

function companyOf(text: string): readonly string[] {
  const words = wordsOf(text);
  const last = words.findLastIndex((word) => !KINDS.has(word));
  return last < 0 ? words : words.slice(0, last + 1);
}

const begins = (words: readonly string[], other: readonly string[]) =>
  words.every((word, at) => word === other[at]);

/** The title and the company as every site writes them, or nothing where a list lacks one of them. */
export function nameOf({
  title,
  company,
}: Pick<NamedJob, "title" | "company">): string | undefined {
  const [role, by] = [wordsOf(title), companyOf(company)];
  return role.length === 0 || by.length === 0 ? undefined : `${role.join(" ")}\n${by.join(" ")}`;
}

/**
 * Whether one place is the other with more said of it, as "Berlin" and "Berlin, Germany" are. One
 * that nobody says proves nothing.
 */
export function samePlace(one: string, other: string): boolean {
  const [short, long] = [wordsOf(one), wordsOf(other)].toSorted((a, b) => a.length - b.length);
  if (short === undefined || long === undefined) return false;
  return short.length > 0 && begins(short, long);
}

export function sameJob(one: NamedJob, other: NamedJob): boolean {
  const name = nameOf(one);
  return name !== undefined && name === nameOf(other) && samePlace(one.place, other.place);
}
