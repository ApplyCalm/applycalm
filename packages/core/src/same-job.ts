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

// The note that a job is open to every gender, as "(m/w/d)", which some sites leave out. It names men
// and women in one of these pairs. "(B/C)" is a driving licence, and "(D/F)" two languages.
const NOTE = /[([]\s*(\p{L}+(?:\s*[/|*]\s*\p{L}+)+)\s*[)\]]/gu;
const PAIRS = ["m w", "m f", "m v", "m k", "m z", "m n", "h f", "h m", "м ж"].map((pair) =>
  pair.split(" "),
);
const GENDERS = new Set(["div", "d", "x", "i", ...PAIRS.flat()]);

function isForAll(note: string): boolean {
  const parts = note.split(/[\s/|*]+/u);
  const pairs = PAIRS.some((pair) => pair.every((part) => parts.includes(part)));
  return pairs && parts.every((part) => GENDERS.has(part));
}

/** `text` in small letters without the marks over them, as one site writes "Zurich" for "Zürich". */
const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/\p{M}|ـ/gu, "")
    .replaceAll(NOTE, (all: string, note: string) => (isForAll(note) ? " " : all));

// "C++" and "C#" are two words.
const WORD = /[\p{L}\p{N}+#]+/gu;
const wordsOf = (text: string): readonly string[] => plain(text).match(WORD) ?? [];

function companyOf(text: string): readonly string[] {
  const words = wordsOf(text);
  const last = words.findLastIndex((word) => !KINDS.has(word));
  return last < 0 ? words : words.slice(0, last + 1);
}

const begins = (words: readonly string[], other: readonly string[]) =>
  words.every((word, at) => word === other[at]);

/**
 * The title and the company as every site writes them, or nothing where a list lacks one of them. The
 * address of a public list writes a company as one word, as "kestrelmaps".
 */
export function nameOf({
  title,
  company,
}: Pick<NamedJob, "title" | "company">): string | undefined {
  const [role, by] = [wordsOf(title), companyOf(company)];
  return role.length === 0 || by.length === 0 ? undefined : `${role.join(" ")}\n${by.join("")}`;
}

// A mark that ends a place's name. A dash or an apostrophe between two letters stands inside one, as
// in "Stratford-upon-Avon" and "King's Lynn".
const NAME_ENDS = /^(?:\s+[\p{P}\p{S}]|[^\s\p{L}\p{N}'’‐-])/u;

/**
 * Whether one place is the other with more said of it, as "Berlin" and "Berlin, Germany" are. With no
 * mark after the name it is another place, as "London Bridge" is not "London". One that nobody says
 * proves nothing.
 */
export function samePlace(one: string, other: string): boolean {
  const [short, long] = [one, other].toSorted((a, b) => wordsOf(a).length - wordsOf(b).length);
  if (short === undefined || long === undefined) return false;
  const [words, longer] = [wordsOf(short), wordsOf(long)];
  if (words.length === 0 || !begins(words, longer)) return false;
  if (words.length === longer.length) return true;
  const last = [...plain(long).matchAll(WORD)][words.length - 1];
  return last !== undefined && NAME_ENDS.test(plain(long).slice(last.index + last[0].length));
}

export function sameJob(one: NamedJob, other: NamedJob): boolean {
  const name = nameOf(one);
  return name !== undefined && name === nameOf(other) && samePlace(one.place, other.place);
}
