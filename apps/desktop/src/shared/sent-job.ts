// What the person sent from the message box of a new application (ARCHITECTURE §5, step 1): a job
// link, several of them, or words that name a company and role. The page and the main process both
// read it here, so the box sends only what a run starts from.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { Schema } from "effect";
import type { TabState } from "./browser.ts";

/** The most characters the app takes from the box, which a found link keeps to as well. */
export const SENT_MAX = 2000;
/** The most links that start at once. */
export const LINKS_MAX = 100;
/** The most characters of a list of links, with room for words around the longest hundred. */
export const SENT_LINKS_MAX = LINKS_MAX * (SENT_MAX + 100);

/** What the box of a new application at the computer sends, which can be a list of job links too. */
export const SentJobsSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(SENT_LINKS_MAX),
);

/** Of several links, `count` started before one failed, and `rest` did not. */
export const SomeStartedSchema = Schema.Struct({
  kind: Schema.Literal("someStarted"),
  count: Schema.Int,
  rest: Schema.Array(Schema.String),
});

// One word that starts as an address with a scheme does, such as file: or javascript:.
const SCHEMED = /^[a-z][a-z\d+.-]*:/i;
// A whole address among other text. Markdown ends one at "](", a mail at "<" and Arabic text with
// a mark that shows nothing. Where it is the text of a link, the address under it comes second.
const ADDRESS = /(https?:\/\/(?:(?!\]\()[^\s<>"`\p{Cf}])+)(?:(?:\]\(|<)(https?:\/\/[^\s<>"]+))?/giu;
const MARKS = /[,;.:!?*'’”»،؛؟]+$/u;

/** Several links, each a job of its own, with what stands beside them. */
export interface SentLinks {
  readonly kind: "links";
  readonly links: readonly string[];
  /** How many links were there again. */
  readonly twice: number;
  /** How many lines hold no link the tab may open. */
  readonly leftOut: number;
}

export type SentJob =
  | { readonly kind: "link"; readonly link: string }
  | SentLinks
  /** A list of more links than start at once. */
  | { readonly kind: "tooMany"; readonly found: number }
  | { readonly kind: "words"; readonly words: string }
  | { readonly kind: "none" };

/** `address` without the marks of the text around it, such as a comma or the bracket of a link. */
function bare(address: string): string {
  const text = address.replace(MARKS, "");
  const more = (close: string, open: string) =>
    text.endsWith(close) && text.split(close).length > text.split(open).length;
  return more(")", "(") || more("]", "[") ? bare(text.slice(0, -1)) : text;
}

const isHome = ({ pathname, search }: URL) => pathname === "/" && search === "";

/** The jobs' links in `line`. A company's home page beside one is no job. */
function linksIn(line: string): readonly string[] {
  const found = [...line.matchAll(ADDRESS)].flatMap(([, text = "", under = ""]) => {
    const [shown, target] = [addressToOpen(bare(text)), addressToOpen(bare(under))];
    // A mail can put a redirect of its own under the address a person reads.
    return (shown === undefined || isHome(shown) ? (target ?? shown) : shown) ?? [];
  });
  const jobs = found.some((address) => !isHome(address))
    ? found.filter((address) => !isHome(address))
    : found;
  return [...new Set(jobs.map(({ href }) => href))].filter(({ length }) => length <= SENT_MAX);
}

/** The links of `text`, where two lines or more hold one. */
function linksOf(text: string): SentLinks | undefined {
  const lines = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map(linksIn);
  const linked = lines.filter(({ length }) => length > 0);
  if (linked.length < 2) return undefined;
  const all = linked.flat();
  const links = [...new Set(all)];
  return {
    kind: "links",
    links,
    twice: all.length - links.length,
    leftOut: lines.length - linked.length,
  };
}

/**
 * The link `sent` is, as the tab would open it, the links on its lines, or the words it is, trimmed.
 * One word with a scheme the tab may not open is neither, so no search is made for a file's address.
 * Nor is text past the limit, which the main process would refuse.
 */
export function sentJob(sent: string): SentJob {
  if (sent.length > SENT_LINKS_MAX) return { kind: "none" };
  const text = sent.trim();
  const several = linksOf(text);
  if (several !== undefined) {
    const found = several.links.length;
    return found > LINKS_MAX ? { kind: "tooMany", found } : several;
  }
  if (sent.length > SENT_MAX) return { kind: "none" };
  const address = addressToOpen(text);
  if (address !== undefined) return { kind: "link", link: address.href };
  if (text === "" || (!/\s/.test(text) && SCHEMED.test(text))) return { kind: "none" };
  return { kind: "words", words: text };
}

const WEB_SCHEME = /^https?:\/\//i;

/** The address of the page a tab shows, or undefined unless it is a web page that loaded. */
export function pageToSave(tab: Pick<TabState, "address" | "loading" | "failed">): URL | undefined {
  const address = tab.address.trim();
  const isLoaded = !tab.loading && tab.failed === undefined;
  return isLoaded && WEB_SCHEME.test(address) ? addressToOpen(address) : undefined;
}

/** Whether Send starts something of `sent`, where `links` says that the agent takes links alone. */
export function startable(sent: string, links: boolean): boolean {
  const { kind } = sentJob(sent);
  return kind === "link" || kind === "links" || (kind === "words" && !links);
}

/** The most characters the box takes of `text`: a list of links can be longer than words. */
export const mostSent = (text: string): number =>
  linksOf(text) === undefined ? SENT_MAX : SENT_LINKS_MAX;
