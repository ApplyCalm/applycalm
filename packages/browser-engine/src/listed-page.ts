// A page with a list of jobs, as an agent is given it (ARCHITECTURE §6.6): the words of its main
// part, with a number for each link in place of its address. ApplyCalm keeps the addresses, so no
// job opens one the agent made up, and each job's own words, so every quote can be checked.
import { type ElementLine, elementLinesOf, partsOf, textOf } from "./elements.ts";
import { linesOf, type TreeLine } from "./labelled-tree.ts";

/** About as much as forty jobs of a wordy list take. */
const TEXT_MAX = 60_000;
/** The most of one job's words. */
const WORDS_MAX = 2000;

// What stands around a page's own content, or over it, as its messages do, and what the person
// typed or picked in it. None of it is the list.
const LEFT_OUT = new Set(
  [
    "alertdialog banner complementary contentinfo dialog log menu menubar navigation",
    "checkbox combobox listbox option radio radiogroup searchbox slider spinbutton switch textbox",
  ]
    .join(" ")
    .split(" "),
);
const ROWS = new Set(["article", "listitem", "row"]);
// Roles that say nothing of what kind of thing a sibling is.
const PLAIN = new Set(["", "generic", "text", "paragraph", "img"]);

// What sites add to a link to follow who pressed it. The same job would look new without this.
const FOLLOWS = /^(?:utm_.*|gclid|fbclid|msclkid|mc_[ce]id|trk|trackingid|refid|ebp)$/i;

/** The address of a job without what only follows the reader, so one job has one address. */
export function jobAddress(address: string): string {
  const url = new URL(address);
  const extra = [...url.searchParams.keys()].filter((name) => FOLLOWS.test(name));
  for (const name of extra) url.searchParams.delete(name);
  return url.href;
}

const squashed = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]|ـ/gu, "");

/** Whether `words` say `part`, whatever stands between its words. */
export function says(words: string, part: string): boolean {
  const sought = squashed(part);
  return sought !== "" && squashed(words).includes(sought);
}

/** A line of the page the agent sees. */
interface Shown {
  readonly index: number;
  readonly words: string;
  readonly mark: string;
  readonly link?: number;
}

interface Read {
  readonly lines: readonly TreeLine[];
  readonly raw: readonly string[];
  readonly seen: ReadonlyMap<number, ElementLine>;
}

const holds = (line: TreeLine, index: number) => index >= line.index && index < line.end;

/** The lines to show: those of the page's main part, or of the whole page when it names none. */
function keptLines({ lines, raw }: Read): readonly TreeLine[] {
  const mains = lines.filter(({ role }) => role === "main");
  const main = mains.toSorted((a, b) => b.end - b.index - (a.end - a.index))[0];
  const kept: TreeLine[] = [];
  let at = main?.index ?? 0;
  while (at < (main?.end ?? raw.length)) {
    const line = lines[at];
    if (line !== undefined && !LEFT_OUT.has(line.role)) kept.push(line);
    at = line !== undefined && LEFT_OUT.has(line.role) ? line.end : at + 1;
  }
  return kept;
}

/** The text a line writes after its key. */
function tailOf(raw: string): string {
  const parts = partsOf(raw);
  if (parts === undefined || parts.key.startsWith("/")) return "";
  return parts.tail.startsWith(": ") ? textOf(parts.tail.slice(2)) : "";
}

/** Whether a link leads to a page of its own, off the one it stands on. */
function leadsOn(address: string | undefined, page: string): address is string {
  if (address === undefined || !/^https?:/.test(address)) return false;
  const [to, from] = [new URL(address), new URL(page)];
  // A site may keep its whole address after the "#".
  if (/^#!?\//.test(to.hash)) return to.href !== from.href;
  [to.hash, from.hash] = ["", ""];
  return to.href !== from.href;
}

/** Shows each kept line that says something, and gives each link that leads on its number. */
function shownLines(read: Read, addressOf: (ref: string) => string | undefined) {
  const addresses: string[] = [];
  const shown: Shown[] = [];
  // The links and buttons around a line, whose names say again what they hold.
  let around: readonly { readonly end: number; readonly name: string }[] = [];
  for (const { index, end, ref = "", role } of keptLines(read)) {
    around = around.filter((each) => each.end > index);
    const name = read.seen.get(index)?.seen.name ?? "";
    const tail = tailOf(read.raw[index] ?? "");
    const pressed = role === "link" || role === "button";
    const own = pressed || role === "heading" || role === "img" ? name : "";
    // A heading that holds other lines is told by those.
    const words = role === "heading" && end > index + 1 ? tail : own || tail;
    const address = role === "link" ? addressOf(ref) : undefined;
    if (address !== undefined) addresses.push(jobAddress(address));
    const again = around.some((each) => says(each.name, words));
    if (pressed && name !== "") around = [...around, { end, name }];
    if (words === "" || (again && address === undefined)) continue;
    const mark = role === "heading" ? "# " : role === "button" ? "(button) " : "";
    shown.push(
      address === undefined
        ? { index, words, mark }
        : { index, words, mark: `[${String(addresses.length)}] `, link: addresses.length },
    );
  }
  return { shown, addresses };
}

/** The lines as text, each row of a list starting with a dash, cut at the last line that fits. */
function textFrom(shown: readonly Shown[], rows: readonly TreeLine[]) {
  const begun = new Set<number>();
  const written: string[] = [];
  let length = 0;
  for (const { index, words, mark } of shown) {
    const inside = rows.filter((row) => holds(row, index));
    const row = inside.at(-1);
    const first = row !== undefined && !begun.has(row.index);
    for (const each of inside) begun.add(each.index);
    const lead = first ? `${"  ".repeat(inside.length - 1)}- ` : "  ".repeat(inside.length);
    const line = `${lead}${mark}${words}`;
    length += line.length + 1;
    if (length > TEXT_MAX) return { text: written.join("\n"), cut: true };
    written.push(line);
  }
  return { text: written.join("\n"), cut: false };
}

/** The lines right around each line, by its place, the page itself left out. */
function parentsOf(lines: readonly TreeLine[]): ReadonlyMap<number, TreeLine> {
  const parents = new Map<number, TreeLine>();
  let open: readonly TreeLine[] = [];
  for (const line of lines) {
    open = open.filter(({ end }) => end > line.index);
    const parent = open.at(-1);
    if (parent !== undefined) parents.set(line.index, parent);
    if (line.end > line.index + 1) open = [...open, line];
  }
  return parents;
}

/** Whether `line` is another of the kind of thing `to` is. */
const alike = (line: TreeLine, to: TreeLine) =>
  line.index !== to.index && line.role === to.role && !PLAIN.has(line.role);

/** Finds the row of each job: the most of the page around its link that holds no other's. */
function rowsOf(read: Read, shown: readonly Shown[], addresses: readonly string[]) {
  const parents = parentsOf(read.lines);
  const links = shown.flatMap(({ index, link }) =>
    link === undefined ? [] : [{ index, link, address: addresses[link - 1] }],
  );
  const childrenOf = (parent: TreeLine) =>
    read.lines.filter(({ index }) => parents.get(index)?.index === parent.index);
  const wordsIn = (parts: readonly TreeLine[]) =>
    shown.flatMap(({ index, words }) => (parts.some((part) => holds(part, index)) ? [words] : []));

  return (chosen: readonly number[]): ReadonlyMap<number, string> => {
    const picked = links.filter(({ link }) => chosen.includes(link));
    const rowOf = ({ index, address }: (typeof links)[number]): string => {
      const others = picked.filter((each) => each.address !== address);
      const alien = (line: TreeLine) => others.some((each) => holds(line, each.index));
      const linked = (line: TreeLine) => links.some((each) => holds(line, each.index));
      let row = read.lines[index];
      let parent = parents.get(index);
      while (row !== undefined && parent !== undefined && !alien(parent)) {
        const from = row;
        // A row holds other links than its job's, as the company's.
        const next = (each: TreeLine) => alike(each, from) && linked(each);
        if (from.role !== "link" && childrenOf(parent).some(next)) break;
        row = parent;
        parent = parents.get(parent.index);
      }
      if (row === undefined) return "";
      const at = row;
      const own = wordsIn([at]);
      if (own.length > 1 || parent === undefined) return own.join(" ").slice(0, WORDS_MAX);
      // The page draws its jobs one after another, so the lines after the title are the job's.
      const after = childrenOf(parent).filter((each) => each.index > at.index);
      const next = after.findIndex((each) => alike(each, at) || alien(each));
      const rest = next === -1 ? after : after.slice(0, next);
      return wordsIn([at, ...rest])
        .join(" ")
        .slice(0, WORDS_MAX);
    };
    return new Map(picked.map((each) => [each.link, rowOf(each)]));
  };
}

export interface ListedPage {
  readonly text: string;
  /** Whether the page was longer than what the agent is given. */
  readonly cut: boolean;
  /** Where the link of that number leads. */
  readonly address: (link: number) => string | undefined;
  /** The words of each job of `links`, as the page shows them around its link. */
  readonly wordsOf: (links: readonly number[]) => ReadonlyMap<number, string>;
}

/** What an agent is given of the page read as `tree`, whose `links` lead where each ref says. */
export function listedPage(
  page: { readonly address: string; readonly tree: string },
  links: ReadonlyMap<string, string>,
): ListedPage {
  const read: Read = {
    lines: linesOf(page.tree),
    raw: page.tree.split("\n"),
    seen: new Map(elementLinesOf(page.tree).map((element) => [element.index, element])),
  };
  const { shown, addresses } = shownLines(read, (ref) => {
    const address = links.get(ref);
    return leadsOn(address, page.address) ? address : undefined;
  });
  const rows = read.lines.filter(({ role }) => ROWS.has(role));
  return {
    ...textFrom(shown, rows),
    address: (link) => addresses[link - 1],
    wordsOf: rowsOf(read, shown, addresses),
  };
}
