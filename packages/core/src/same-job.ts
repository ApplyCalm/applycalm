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
const equal = (words: readonly string[], other: readonly string[]) =>
  words.length > 0 && words.length === other.length && begins(words, other);

/** Whether one place is the other with more said of it, as "Berlin" and "Berlin, Germany" are. */
function samePlace(one: string, other: string): boolean {
  const [short, long] = [wordsOf(one), wordsOf(other)].toSorted((a, b) => a.length - b.length);
  if (short === undefined || long === undefined) return false;
  return short.length === 0 ? long.length === 0 : begins(short, long);
}

export const sameJob = (one: NamedJob, other: NamedJob): boolean =>
  equal(wordsOf(one.title), wordsOf(other.title)) &&
  equal(companyOf(one.company), companyOf(other.company)) &&
  samePlace(one.place, other.place);
