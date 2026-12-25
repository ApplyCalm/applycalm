// How a text of another application is written for an agent (ARCHITECTURE §3.6): on one line, with
// no character a reader cannot see, no query on a link, and cut at a length. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).

/** A text as the agent gets it. */
export interface ToldText {
  readonly text: string;
  /** It lost its end, or a link in it lost its query or its fragment. */
  readonly cut: boolean;
  /** It holds what may be a link's secret or the writer's own words, so it is not told as it is. */
  readonly unsure: boolean;
}

// The two joiners shape the words of Persian and of Indian scripts, so they stay.
const UNSEEN = /(?![\u200C\u200D])[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu;
/** Where a web address starts for certain. */
const ADDRESS = /[a-z][a-z\d+.-]*:\/\/|www\./iu;
/** C#, F# or a number such as #4 at the start of a word, whose # starts no fragment. */
const MARK = /^[^\p{L}\d/?#]*(?:[a-z]#|#\d{1,4})(?![\p{L}\d])/iu;
/** A ? or # with nothing but marks after it, which ends a sentence. */
const LAST = /[?#][\p{P}\p{S}]*$/u;

/**
 * `word` with no query or fragment on its link. It is unsure when it may hold a name and password, or
 * a ? or # that no certain address stands before, as an address with no https looks like any word.
 */
function bare(word: string): ToldText {
  const named = word.includes("@") && /[:/\\]/u.test(word);
  const start = word.search(ADDRESS);
  const before = start === -1 ? word.replace(LAST, "") : word.slice(0, start);
  const unsure = named || /[?#]/u.test(before.replace(MARK, ""));
  const link = start === -1 ? "" : word.slice(start);
  const secret = link.replace(LAST, "").search(/[?#]/u);
  if (secret === -1) return { text: word, cut: false, unsure };
  return { text: word.slice(0, start + secret), cut: true, unsure };
}

/** `text` on one line, as a reader sees it, cut after `longest` characters. */
export function toldText(text: string, longest: number): ToldText {
  const words = text
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Z}]+/gu, " ")
    .replace(UNSEEN, "")
    .trim()
    .split(" ")
    .map(bare);
  const unsure = words.some((word) => word.unsure);
  const line = words.map((word) => word.text).join(" ");
  const letters = Array.from(line);
  if (letters.length <= longest) return { text: line, cut: words.some(({ cut }) => cut), unsure };
  return { text: `${letters.slice(0, longest).join("").trimEnd()}…`, cut: true, unsure };
}

// A person can paste where a file of theirs lies, which names their account on the computer.
const FILE_PATH =
  /file:\/\/|(?:^|[\s"'(=:[{<,;|«“‘„‹،؛])(?:~[\\/]|[a-z]:[\\/]|\\{2}|[\\/]+[^\s\\/]+[\\/]+[^\s\\/])/iu;
/** The start of a web address, whose slashes begin no path. */
const WEB = /https?:\/\/(?!\/)/giu;

/** Whether `text` holds the path of a file on a computer. */
export const holdsFilePath = (text: string): boolean => FILE_PATH.test(text.replace(WEB, ""));
