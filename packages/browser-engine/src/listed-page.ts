// A page with a list of jobs, as an agent is given it (ARCHITECTURE §6.6): the words of its main
// part, with a number for each link in place of its address. ApplyCalm keeps the addresses, so no
// job opens one the agent made up, and each job's own words, so every quote can be checked.
import { type ElementLine, elementLinesOf } from "./elements.ts";
import { partsOf, textOf } from "./read-line.ts";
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

// Scripts that write their words with no space between, where two letters can be a whole word.
const UNSPACED =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;

// The later digits of one number, as the "000" of "72,000" and the "82,000" of "1,82,000".
const GOES_ON = /(?<=\p{N}[.,'’٬٫])(?:\p{N}{2}[.,'’٬٫])*\p{N}{3}(?!\p{N})/uy;

/** The words of `text` in one run, and where in it a word starts. */
function runOf(text: string) {
  const plain = text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/\p{M}|ـ/gu, "");
  const starts = new Set<number>();
  const inNumber = new Set<number>();
  let run = "";
  for (const { 0: word, index } of plain.matchAll(/[\p{L}\p{N}]+/gu)) {
    starts.add(run.length);
    GOES_ON.lastIndex = index;
    if (GOES_ON.test(plain)) inNumber.add(run.length);
    run += word;
  }
  return { run, starts, inNumber };
}

/** Digits, Latin letters, or any other. The first two end where another kind begins. */
const kindOf = (letter: string) =>
  /\p{N}/u.test(letter) ? "digit" : /\p{sc=Latin}/u.test(letter) ? "latin" : "other";

/** Whether `words` say `part`, whatever stands between its words. */
export function says(words: string, part: string): boolean {
  const [{ run: sought }, { run, starts, inNumber }] = [runOf(part), runOf(words)];
  if (sought === "") return false;
  // A few letters stand inside other words of any text, so they prove something only as a word.
  const letters = Array.from(sought);
  const few = letters.length < (UNSPACED.test(sought) ? 2 : 4);
  /** Whether a word ends or starts at `at`, the place next to the `edge` letter of what is sought. */
  const parts = (at: number, edge: string) => {
    if (at === run.length || starts.has(at)) return true;
    if (kindOf(edge) === "other") return !few;
    // indexOf counts UTF-16 units. Either neighbour can take two.
    const before = kindOf(run.slice(Math.max(0, at - 2), at).match(/.$/u)?.[0] ?? "");
    const next = kindOf(run.slice(at, at + 2).match(/^./u)?.[0] ?? "");
    // "C1" is no "C", but "72,000EUR" is "72,000", and an Arabic "and" stands before any word.
    return before !== next && (!few || before === "other" || next === "other");
  };
  for (let at = run.indexOf(sought); at >= 0; at = run.indexOf(sought, at + 1))
    if (
      !inNumber.has(at) &&
      parts(at, letters[0] ?? "") &&
      parts(at + sought.length, letters.at(-1) ?? "")
    )
      return true;
  return false;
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
    if (address !== undefined) addresses.push(address);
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
    length += line.length + (written.length === 0 ? 0 : 1);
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

/** An address by the parts a site finds its pages with, a number in one standing for any. */
function shapeOf(address: string) {
  const { origin, pathname, hash, searchParams } = new URL(address);
  const parts = `${pathname}${/^#!?\//.test(hash) ? hash : ""}`.split("/").filter(Boolean);
  const kinds = parts.map((part) => (/\d/.test(part) ? "0" : part));
  const last = kinds.pop() === "0" ? "0" : "name";
  const [first = "", ...rest] = kinds;
  const names = [...searchParams.keys()].toSorted().join("&");
  return { first, rest: [origin, ...rest, last, names].join("/"), deep: rest.length > 0 };
}

type Shape = ReturnType<typeof shapeOf>;

/** Whether two addresses look like two jobs of one site. A board can start each with its employer. */
const alikeJobs = (one: Shape, other: Shape) =>
  one.rest === other.rest && (one.first === other.first || one.deep);

/** The links of the page that are jobs, by those of `jobs` they are or look like. */
function jobLinksOf(addresses: readonly string[]) {
  const all = [...new Set(addresses)].map((address) => ({ address, shape: shapeOf(address) }));
  return (jobs: ReadonlySet<string>): ReadonlySet<string> => {
    const shapes = [...jobs].map(shapeOf);
    const isJob = ({ address, shape }: (typeof all)[number]) =>
      jobs.has(address) || shapes.some((job) => alikeJobs(shape, job));
    return new Set(all.filter(isJob).map(({ address }) => address));
  };
}

/** The jobs of the page a search has, and how many links beside those look like more of them. */
function standingOf(addresses: readonly string[]) {
  const all = [...new Set(addresses)];
  return (jobs: ReadonlySet<string>) => {
    const read = all.filter((address) => jobs.has(address)).map(shapeOf);
    const others = all.filter((address) => !jobs.has(address)).map(shapeOf);
    const left = others.filter((each) => read.some((job) => alikeJobs(each, job)));
    return { read: read.length, left: left.length };
  };
}

/** Finds the lines of each job's row: the most of the page around its link that holds no other's. */
function rowsOf(read: Read, shown: readonly Shown[], addresses: readonly string[]) {
  const parents = parentsOf(read.lines);
  const links = shown.flatMap(({ index, link = 0 }) => {
    const address = addresses[link - 1];
    return address === undefined ? [] : [{ index, link, address, shape: shapeOf(address) }];
  });
  const childrenOf = (parent: TreeLine) =>
    read.lines.filter(({ index }) => parents.get(index)?.index === parent.index);
  const linesSaid = (part: TreeLine) => shown.filter(({ index }) => holds(part, index)).length;

  const headed = (within: TreeLine, but?: TreeLine) =>
    read.lines.some(
      ({ role, index }) =>
        role === "heading" && holds(within, index) && !(but && holds(but, index)),
    );
  /** Whether the row of a page's only job ends below `parent`, with no other job to bound it. */
  const ends = (row: TreeLine, parent: TreeLine) =>
    read.lines.some((each) => ROWS.has(each.role) && holds(each, row.index))
      ? ROWS.has(row.role)
      : parent.role === "main" || !parents.has(parent.index) || headed(parent, row);

  return (chosen: readonly number[]): ReadonlyMap<number, readonly TreeLine[]> => {
    const picked = links.filter(({ link }) => chosen.includes(link));
    const rowOf = ({ index, address, shape }: (typeof links)[number]): readonly TreeLine[] => {
      // The page's other jobs bound a row too, or one job picked alone would take their words.
      const others = links.filter(
        (each) =>
          each.address !== address && (picked.includes(each) || alikeJobs(each.shape, shape)),
      );
      const alien = (line: TreeLine) => others.some((each) => holds(line, each.index));
      const linked = (line: TreeLine) => links.some((each) => holds(line, each.index));
      let row = read.lines[index];
      let parent = parents.get(index);
      while (row !== undefined && parent !== undefined && !alien(parent)) {
        const from = row;
        if (others.length === 0 && ends(from, parent)) break;
        // A row holds other links than its job's, as the company's.
        const next = (each: TreeLine) => alike(each, from) && linked(each);
        if (from.role !== "link" && childrenOf(parent).some(next)) break;
        row = parent;
        parent = parents.get(parent.index);
      }
      if (row === undefined) return [];
      const at = row;
      if (linesSaid(at) > 1 || parent === undefined) return [at];
      // The page draws its jobs one after another, so the lines after the title are the job's.
      const after = childrenOf(parent).filter((each) => each.index > at.index);
      const next = after.findIndex(
        (each) => alike(each, at) || alien(each) || (others.length === 0 && headed(each)),
      );
      return [at, ...(next === -1 ? after : after.slice(0, next))];
    };
    return new Map(picked.map((each) => [each.link, rowOf(each)]));
  };
}

export interface ListedPage {
  readonly text: string;
  /** Whether the page was longer than what the agent is given. */
  readonly cut: boolean;
  /** Whether a row of the page was left out, as the search has its job. */
  readonly had: boolean;
  /** How many jobs of the page are among `jobs`, and how many like them are not. */
  readonly standing: (jobs: ReadonlySet<string>) => {
    readonly read: number;
    readonly left: number;
  };
  /** Where the links lead that are among `jobs`, wherever those stand, or look like one of them. */
  readonly jobLinks: (jobs: ReadonlySet<string>) => ReadonlySet<string>;
  /** Where the link of that number leads. */
  readonly address: (link: number) => string | undefined;
  /** The words of each job of `links`, as the page shows them around its link. */
  readonly wordsOf: (links: readonly number[]) => ReadonlyMap<number, string>;
}

/**
 * What an agent is given of the page read as `tree`, whose `links` lead where each ref says. The
 * rows of the jobs a search `has` stay out of the text, so it is the next ones the agent reads.
 */
export function listedPage(
  page: { readonly address: string; readonly tree: string },
  links: ReadonlyMap<string, string>,
  has: ReadonlySet<string> = new Set(),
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
  const linesOfJobs = rowsOf(read, shown, addresses);
  const known = addresses.flatMap((address, at) => (has.has(address) ? [at + 1] : []));
  const left = [...linesOfJobs(known).values()].flat();
  const isLeft = ({ index }: Shown) => left.some((line) => holds(line, index));
  const wordsIn = (lines: readonly TreeLine[]) =>
    shown.filter(({ index }) => lines.some((line) => holds(line, index))).map((each) => each.words);
  return {
    ...textFrom(
      shown.filter((line) => !isLeft(line)),
      rows,
    ),
    had: known.length > 0,
    standing: standingOf(addresses),
    jobLinks: jobLinksOf(addresses),
    address: (link) => addresses[link - 1],
    wordsOf: (chosen) =>
      new Map(
        [...linesOfJobs(chosen)].map(([link, lines]) => [
          link,
          wordsIn(lines).join(" ").slice(0, WORDS_MAX),
        ]),
      ),
  };
}
