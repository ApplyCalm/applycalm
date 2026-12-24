// How a text of another application is written for an agent (ARCHITECTURE §3.6): on one line, with
// no character a reader cannot see, no query on a link, and cut at a length. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).

/** A text as the agent gets it. */
export interface ToldText {
  readonly text: string;
  /** It lost its end, or a link in it lost its query, its fragment or a name and password. */
  readonly cut: boolean;
  /** It holds what may be a link's secret or the writer's own words, so it is not told as it is. */
  readonly unsure: boolean;
}

// The two joiners shape the words of Persian and of Indian scripts, so they stay.
const UNSEEN = /(?![\u200C\u200D])[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu;
const LINK = /[a-z][a-z\d+.-]*:\/\/|www\./iu;
const HOST = /[\p{L}\d]\.[\p{L}\d]|:\d+(?:\/|$)/u;
/** C# or F# between slashes or commas, whose # starts no fragment. */
const LANGUAGE = /(?<=^|[/,(+&|])[a-z]#(?=$|[/,;.:)+&|!?])/giu;
const PLAIN_WORD = /^[\p{L}.-]{0,20}\d{0,2}$/u;

/** Where the query or the fragment of `word` starts. Marks at its very end start none. */
function secretAt(word: string): number {
  const at = word.search(/[?#]/u);
  return at === -1 || /^[\p{P}\p{S}]*$/u.test(word.slice(at)) ? -1 : at;
}

/** `word` without what can sign a person in, as far as it can be told from a person's own words. */
function bare(word: string): ToldText {
  if (LINK.test(word)) {
    const unnamed = word.replace(/:\/\/[^/?#]*@/gu, "://");
    const at = secretAt(unnamed);
    const text = at === -1 ? unnamed : unnamed.slice(0, at);
    return { text, cut: text !== word, unsure: false };
  }
  const unnamed = word.replace(/[^/@:(]+:[^/@]+@(?=[^/]+\/)/u, "");
  const masked = unnamed.replace(LANGUAGE, "__");
  const at = secretAt(masked);
  const head = at === -1 ? masked : masked.slice(0, at);
  const host = HOST.test(head);
  // A page's address can end in /c#/ and a code, so only plain words may follow the language.
  const after =
    masked === unnamed ? [] : head.slice(head.indexOf("__") + 2).split(/[^\p{L}\d.-]+/u);
  const odd = host && !after.every((part) => PLAIN_WORD.test(part));
  if (at === -1) return { text: unnamed, cut: unnamed !== word, unsure: odd };
  const keyed = masked.slice(at).includes("=");
  if (keyed && host) return { text: unnamed.slice(0, at), cut: true, unsure: odd };
  return { text: unnamed, cut: unnamed !== word, unsure: odd || keyed || host };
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
  /file:\/\/|(?:^|[\s"'(=:[{<,;|«“‘„‹،؛])(?:~\/|\/[^\s/]+\/[^\s/]|[a-z]:[\\/](?!\/)|\\\\\w)/iu;

/** Whether `text` holds the path of a file on a computer. */
export const holdsFilePath = (text: string): boolean => FILE_PATH.test(text);
