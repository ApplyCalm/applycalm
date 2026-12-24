// How a text of another application is written for an agent (ARCHITECTURE §3.6): on one line, with
// no character a reader cannot see, no query on a link, and cut at a length. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).

/** A text as the agent gets it, and whether it was cut. */
export interface ToldText {
  readonly text: string;
  readonly cut: boolean;
}

// The two joiners shape the words of Persian and of Indian scripts, so they stay.
const UNSEEN = /(?![\u200C\u200D])[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu;
const LINK = /(?:[a-z][a-z\d+.-]*:\/\/|www\.|[\p{L}\d-]+\.[\p{L}\d.-]+\/)[^\s"'<>]*/giu;

/** `link` without what can sign a person in: its query, its fragment and a name and password. */
const bareLink = (link: string): string =>
  link.replace(/[?#].*$/u, "").replace(/^([^/]*:\/\/)?[^/]*@/u, "$1");

/** `text` on one line, as a reader sees it, cut after `longest` characters. */
export function toldText(text: string, longest: number): ToldText {
  const line = text
    .normalize("NFC")
    .replace(/[\p{Cc}\p{Z}]+/gu, " ")
    .replace(UNSEEN, "")
    .replace(LINK, bareLink)
    .trim();
  const letters = Array.from(line);
  if (letters.length <= longest) return { text: line, cut: false };
  return { text: `${letters.slice(0, longest).join("").trimEnd()}…`, cut: true };
}

// A person can paste where a file of theirs lies, which names their account on the computer.
const FILE_PATH =
  /file:\/\/|(?:^|[\s"'(=:])(?:~\/|\/(?:Users|home|root|Volumes|private|tmp|var|mnt|media|opt)\/|[a-z]:[\\/](?!\/)|\\\\\w)/iu;

/** Whether `text` holds the path of a file on a computer. */
export const holdsFilePath = (text: string): boolean => FILE_PATH.test(text);
