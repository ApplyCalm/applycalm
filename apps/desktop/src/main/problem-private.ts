// Names the kinds of private words a problem report seems to hold, since the issue is public. It
// changes and blocks nothing, and runs on this computer alone (PRIVACY.md).
import { PRIVATE_KINDS, type PrivateKind } from "../shared/problem-report.ts";
import { SECRET } from "./mention-private.ts";

/** What the workspace knows of the person that a report could name. */
export interface KnownPerson {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  /** The companies they applied to. */
  readonly companies: readonly string[];
}

const EMAIL = /[^\s@]+@[^\s@]+\.\p{L}{2,}/u;
const LINK = /https?:\/\/\S|\bwww\.\S/i;
const PATH = /\/(?:Users|home|root|Volumes)\/|~\/|\b[a-z]:(?:\\|\/(?!\/))|\\\\\w/i;
// The first letters of keys that providers give out, a signed token, and a name with its value.
const KEYS = [
  /\b(?:sk|pk|rk)-[\w-]{12,}/,
  /\b(?:gh[a-z]_|github_pat_|xox[a-z]-|AKIA|AIza)[\w-]{12,}/,
  /\beyJ[\w-]{8,}\.[\w-]{8,}/,
  new RegExp(`(?:api[_ -]?key|passwd|secret|token|${SECRET})["']?\\s*[:=]\\s*\\S{4,}`, "iu"),
];

/** Text with one form of each letter and digit, and one space between its words. */
const plain = (text: string): string =>
  text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[٠-٩۰-۹]/g, (digit) => String((digit.codePointAt(0) ?? 0) % 16))
    .replaceAll(/\s+/g, " ")
    .trim();

const LETTER = /[\p{L}\p{N}]/u;
// Arabic writes "to", "by" and "and" as one word with the name after them.
const JOINS_WORDS = /\p{Script=Arabic}/u;

function holdsWords(text: string, words: string): boolean {
  if (words === "") return false;
  if (JOINS_WORDS.test(words)) return text.includes(words);
  let at = text.indexOf(words);
  while (at !== -1) {
    const [before, after] = [text.charAt(at - 1), text.charAt(at + words.length)];
    if (!LETTER.test(before) && !LETTER.test(after)) return true;
    at = text.indexOf(words, at + 1);
  }
  return false;
}

/** Whether `text` names `name`. Up to three letters, such as HP, count only as they are written. */
function names(text: string, name: string): boolean {
  const words = plain(name);
  return words.length <= 3
    ? holdsWords(text, words)
    : holdsWords(text.toLowerCase(), words.toLowerCase());
}

/** The digits a phone number is known by, without the start that says its country. */
const KNOWN_BY = 7;

function holdsPhone(text: string, phone: string): boolean {
  const digits = plain(phone).replaceAll(/\D/g, "").slice(-KNOWN_BY);
  if (digits.length < KNOWN_BY) return false;
  return text.replaceAll(/(?<=\d)[\s().+-]+(?=\d)/g, "").includes(digits);
}

export function privateIn(text: string, person: KnownPerson): readonly PrivateKind[] {
  const read = plain(text);
  // The names of keys are written with "ñ" and without the vowel signs Arabic can add.
  const composed = text.normalize("NFC").replaceAll(/\p{M}/gu, "");
  const found: Record<PrivateKind, boolean> = {
    name: names(read, person.name),
    email: EMAIL.test(text),
    phone: holdsPhone(read, person.phone),
    key: KEYS.some((key) => key.test(composed)),
    link: LINK.test(text),
    path: PATH.test(text),
    company: person.companies.some((company) => names(read, company)),
  };
  return PRIVATE_KINDS.filter((kind) => found[kind]);
}
