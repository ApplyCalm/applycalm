// The question over radio buttons, boxes and switches that stand together, where the page gives
// their group no name (ARCHITECTURE §4.4). It only ever takes a choice from the agent, as the name of
// a group does. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { isAnyPart, lessEnd } from "./answer-words.ts";
import type { ElementLine } from "./elements.ts";
import { isBirthDate } from "./guard/birth-date.ts";
import { mayTakeFile } from "./guard/files.ts";
import { mayBeADate } from "./guard/first-option.ts";
import { isPersonsField } from "./guard/odd.ts";
import { mayHead } from "./heads.ts";
import { depthOf, wordsIn } from "./read-line.ts";
import { GROUP_ROLES } from "./read-roles.ts";
import {
  ANSWERS,
  ASKS,
  asksIn,
  asksNothing,
  namelessIn,
  type Read,
  saidBefore,
  TOLD,
  unmarked,
} from "./said-before.ts";

const squashed = (text: string) => unmarked(text).replaceAll(/\s/g, "");
const isChoice = ({ seen }: ElementLine): boolean =>
  ANSWERS.has(seen.role) && seen.role !== "option";
const roleAt = ({ seenAt }: Read, at: number): string => seenAt.get(at)?.seen.role ?? "";

/** The choices of `found` in series whose lines follow each other. */
function seriesOf(choices: readonly ElementLine[]): ElementLine[][] {
  const series: ElementLine[][] = [];
  for (const choice of choices) {
    const last = series.at(-1);
    if (last?.at(-1)?.index === choice.index - 1) last.push(choice);
    else series.push([choice]);
  }
  return series;
}

/** The places of the lines of what a page tells as it comes, which asks nothing. */
function toldIn(read: Read): Set<number> {
  const told = new Set<number>();
  let depth = Number.POSITIVE_INFINITY;
  for (const [at, line] of read.lines.entries()) {
    const here = depthOf(line);
    if (here === -1) continue;
    if (here <= depth) depth = TOLD.has(roleAt(read, at)) ? here : Number.POSITIVE_INFINITY;
    if (depth !== Number.POSITIVE_INFINITY) told.add(at);
  }
  return told;
}

/**
 * `read` without the lines that only show the names of the choices right before or after them, and
 * without what the page tells.
 */
function withoutLabels(read: Read, choices: readonly ElementLine[]): Read {
  const own = toldIn(read);
  /** Notes the lines from `start` on that show `name`, or the parts of it in turn. */
  const note = (start: number, step: 1 | -1, name: string) => {
    let rest = name;
    for (let at = start; rest !== "" && at >= 0 && at < read.lines.length; at += step) {
      const element = read.seenAt.get(at);
      if (element !== undefined && (isChoice(element) || asksIn(read, element))) return;
      const said = squashed(wordsIn(read.lines[at] ?? ""));
      if (!/[\p{L}\p{N}]/u.test(said)) continue;
      if (!(step === 1 ? rest.startsWith(said) : rest.endsWith(said))) return;
      rest = step === 1 ? rest.slice(said.length) : rest.slice(0, -said.length);
      own.add(at);
    }
  };
  for (const series of seriesOf(choices)) {
    const [first = 0, last = 0] = [series[0]?.index, series.at(-1)?.index];
    const names = series.map(({ seen }) => squashed(seen.name));
    // The labels of several may stand on one line of the page, and so on one of the read.
    for (const name of [names.join(""), names[0] ?? ""]) note(first - 1, -1, name);
    for (const name of [names.join(""), names.at(-1) ?? ""]) note(last + 1, 1, name);
  }
  return { ...read, lines: read.lines.map((line, at) => (own.has(at) ? "" : line)) };
}

/** Whether the name of the button at `at` asks for something only the person gives, and for no file. */
function asksOnButton({ seenAt }: Read, at: number): boolean {
  const { role, name } = seenAt.get(at)?.seen ?? { role: "", name: "" };
  return (
    role === "button" &&
    !mayTakeFile(name) &&
    isPersonsField({ role: "radio", name: "", groups: [name] })
  );
}

/** The place of the last button before `to`, past `from`, or -1. A box after one asks for itself. */
function buttonBefore(read: Read, from: number, to: ElementLine): number {
  if (to.seen.role === "radio") return -1;
  for (let at = to.index - 1; at > from; at -= 1) if (roleAt(read, at) === "button") return at;
  return -1;
}

/** Whether what stands between two choices starts another question, or ends the first one. */
function parts(read: Read, before: ElementLine, choice: ElementLine): boolean {
  const between = Array.from(
    { length: choice.index - before.index },
    (_, at) => before.index + 1 + at,
  );
  const depthAt = (at: number) => depthOf(read.lines[at]);
  // What stands in a block of the first one's own, up to where that ends, is beside it alone.
  const leaves = between.find((at) => depthAt(at) !== -1 && depthAt(at) < before.depth);
  for (const at of between.slice(0, -1)) {
    if (depthAt(at) === -1 || at < (leaves ?? 0)) continue;
    if (asksIn(read, read.seenAt.get(at)) || asksOnButton(read, at)) return true;
    const words = wordsIn(read.lines[at] ?? "");
    if (roleAt(read, at) === "heading" || (!asksNothing(words) && mayHead(words))) return true;
  }
  return buttonBefore(read, before.index, choice) !== -1;
}

/** Choices that stand together, and the depth of the group with a name that asks around them, or -1. */
interface Run {
  readonly choices: ElementLine[];
  readonly group: ElementLine | undefined;
}

function runsOf(read: Read, found: readonly ElementLine[]): Run[] {
  const runs: Run[] = [];
  let open: readonly ElementLine[] = [];
  for (const element of found) {
    const { role, name } = element.seen;
    open = open.filter((group) => group.depth < element.depth);
    if (GROUP_ROLES.has(role) && !ASKS.has(role) && !asksNothing(name)) open = [...open, element];
    if (!isChoice(element)) continue;
    const group = open.at(-1);
    const last = runs.at(-1);
    const before = last?.choices.at(-1);
    if (last === undefined || before === undefined) runs.push({ choices: [element], group });
    else if (last.group !== group || parts(read, before, element))
      runs.push({ choices: [element], group });
    else last.choices.push(element);
  }
  return runs;
}

// Words of these roles run on in one line of the page with the words beside them.
const INLINE = /^\s*- (?:text|strong|emphasis|code|link|mark|subscript|superscript)\b/;
const LINK = /^\s*- link\b/;
// The mark at the end of a question, in Greek the one that is a semicolon elsewhere.
const ENDS_ASKING = /[?؟？﹖\u037E]$|\p{sc=Greek}[^;]*;$/u;

/**
 * Whether `words` are a question by themselves. A short one that names a part of an answer, as "Which
 * month?" does, asks for that part of what stands over it.
 */
function isQuestion(words: string): boolean {
  const bare = unmarked(words).replace(/\s*[([（][^()[\]（）]*[)\]）]$/u, "");
  const said = bare.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const ofAPart = said.length <= 4 && said.some(isAnyPart);
  return !ofAPart && ENDS_ASKING.test(lessEnd(bare, /[\s"'”»]/));
}

/** The place where the line of the page starts that the line at `end` of the read is the end of. */
function startOf({ lines }: Read, end: number): number {
  const depth = depthOf(lines[end]);
  let start = end;
  for (let at = end; at >= 0; at -= 1) {
    const here = depthOf(lines[at]);
    // What a link holds, as its address, stands under it.
    if (here === -1 || here > depth) continue;
    if (here < depth || !INLINE.test(lines[at] ?? "")) break;
    start = at;
  }
  return start;
}

/** Whether a sentence runs on from `before` to `after`, through the words between them. */
const runsOn = (before: string, after: string): boolean =>
  !/[.!?:…。؟？！：]["'”»)\]]*$/u.test(before.trim()) && !/^["'“«([]*\p{Lu}/u.test(after.trim());

/**
 * `read` without the words in bold, and the like, in the middle of a sentence of a text that is too
 * long for a question. They ask as little there as in a text that is one line of the read.
 */
function withoutMiddles(read: Read): Read {
  const lines = [...read.lines];
  for (let end = lines.length - 1; end >= 0; end -= 1) {
    const line = lines[end] ?? "";
    // A link at the end, as "Why do we ask?", makes no question longer.
    if (!INLINE.test(line) || LINK.test(line) || !/[\p{L}\p{N}]/u.test(wordsIn(line))) continue;
    const start = startOf(read, end);
    const pieces = read.lines.slice(start, end + 1).flatMap((each, at) => {
      const words = wordsIn(each);
      return words === "" ? [] : [{ at: start + at, words }];
    });
    const text = pieces.map(({ words }) => words).join(" ");
    const isLong = !mayHead(text) && !isQuestion(text);
    const inside = pieces.filter((_, index) => {
      const [before, after] = [pieces[index - 1], pieces[index + 1]];
      return before !== undefined && after !== undefined && runsOn(before.words, after.words);
    });
    if (isLong) for (const { at } of inside) lines[at] = "";
    end = start;
  }
  return { ...read, lines };
}

/** Words over the first of some choices, and the depth of the block they stand in. */
interface Over {
  readonly asked: readonly string[];
  readonly depth: number;
}

/** What stands right before some choices. */
interface Nearest {
  /** The names of the buttons there that ask for something, back to the first words. */
  readonly buttons: Over;
  /** Where those words start, when they are a question by themselves, so nothing over them counts. */
  readonly question?: number;
}

/** What stands right before `first` in the group at `from`, or in the page for -1. */
function nearestTo(read: Read, from: number, first: ElementLine): Nearest {
  let buttons: Over = { asked: [], depth: Number.POSITIVE_INFINITY };
  for (let at = first.index - 1; at > from; at -= 1) {
    const element = read.seenAt.get(at);
    if (asksIn(read, element) || (element !== undefined && isChoice(element))) break;
    const isButton = element?.seen.role === "button";
    if (isButton && asksOnButton(read, at))
      buttons = {
        asked: [...buttons.asked, element.seen.name],
        depth: Math.min(buttons.depth, element.depth),
      };
    if (isButton && first.seen.role !== "radio") break;
    const start = Math.max(startOf(read, at), from + 1);
    const line = read.lines.slice(start, at + 1);
    at = start;
    // A link by itself, as "Why do we ask?", is beside the question.
    const words = line.every((each) => /^\s*- (?:link\b|\/)/.test(each))
      ? ""
      : line.map(wordsIn).join(" ");
    if (asksNothing(words)) continue;
    // A question may be as long as it likes. Any other longer text is one to read.
    if (isQuestion(words)) return { buttons, question: start };
    if (mayHead(words)) return { buttons };
  }
  return { buttons };
}

/** What may be the question over some choices. */
interface Asked {
  readonly buttons: Over;
  /** The words right before the first, and those farther out, over the block that holds these. */
  readonly words: readonly Over[];
}

/** What may be the question over `run`, its words as one and each by itself. */
function questionsOver(read: Read, asking: Read, { choices, group }: Run): Asked | undefined {
  const [first, last] = [choices[0], choices.at(-1)];
  if (first === undefined || last === undefined) return undefined;
  const { buttons, question = 0 } = nearestTo(read, group?.index ?? -1, first);
  const ofADate = choices.every(({ seen }) => mayBeADate(seen.name));
  // No one agrees to a text with a radio button or a month, so each part of one counts over these.
  const { lines } = ofADate || first.seen.role === "radio" ? read : asking;
  const from = (start: number): Read => ({
    ...read,
    lines: lines.map((line, at) => (at < start ? "" : line)),
  });
  const reads = from(buttonBefore(read, -1, first) + 1);
  const found: Over[] = [];
  let place: Pick<ElementLine, "index" | "depth"> | undefined = first;
  while (place !== undefined) {
    const before = { ...place, seen: first.seen };
    const said = saidBefore(reads, before, last);
    // Words out of a group with a name are not its question.
    if (group !== undefined && said.depth <= group.depth) break;
    // Nothing over a question by itself counts for the choices right after it, but for a birth date
    // over its months, days or years, as with "Why do we ask?" between.
    const near = found.length === 0 && question > 0;
    const words = near
      ? [
          ...said.words.filter((each) => ofADate && isBirthDate(each)),
          ...saidBefore(from(question), before, last).words,
        ]
      : said.words;
    // A longer text is one to read, as what the person agrees to.
    const short = words.filter((each) => /[\p{L}\p{N}]/u.test(each) && mayHead(each));
    const asked = [...new Set([short.join(" "), ...short])].filter((each) => each !== "");
    found.push({ asked, depth: said.depth });
    const { over } = said;
    place = over === undefined ? undefined : { index: over, depth: depthOf(read.lines[over]) };
  }
  return { buttons, words: found };
}

/**
 * Whether the words before the one box of `run` are the question of the field after it, which has no
 * name of its own, as "I have none" stands before the field for a number.
 */
function beforeField(read: Read, { choices: [only, ...more] }: Run): boolean {
  if (only === undefined || more.length > 0 || only.seen.role === "radio") return false;
  for (let at = only.index + 1; at < read.lines.length; at += 1) {
    const element = read.seenAt.get(at);
    if (element !== undefined && asksIn(read, element)) return namelessIn(read, element);
    if (element !== undefined && isChoice(element)) return false;
    if (!asksNothing(wordsIn(read.lines[at] ?? ""))) return false;
  }
  return false;
}

/** What `asked` holds about `choice`, the first of whose run is `first`. */
function askedOf(read: Read, asked: Asked, [first, choice]: readonly ElementLine[]): string[] {
  const { buttons, words } = asked;
  if (first === undefined || choice === undefined) return [];
  // No radio button stands alone, so the question over the first is that of each.
  if (choice.seen.role === "radio") return [...buttons.asked, ...(words[0]?.asked ?? [])];
  // Words in a block that holds the first box alone are about that one.
  const depths = read.lines.slice(first.index, choice.index + 1).map(depthOf);
  const least = Math.min(...depths.filter((depth) => depth !== -1));
  const isOver = ({ depth }: Over) => depth <= least;
  return [buttons, words.find(isOver)].flatMap((one) =>
    one !== undefined && isOver(one) ? one.asked : [],
  );
}

/** `found` with the words over each choice without a group's name that only the person answers. */
export function withQuestions(read: Read, found: readonly ElementLine[]): ElementLine[] {
  const choices = found.filter(isChoice);
  if (choices.length === 0) return [...found];
  const bare = withoutLabels(read, choices);
  const asking = withoutMiddles(bare);
  const theirs = new Map<number, string>();
  for (const run of runsOf(bare, found)) {
    if (beforeField(bare, run)) continue;
    const asked = questionsOver(bare, asking, run);
    if (asked === undefined) continue;
    for (const choice of run.choices) {
      const { role, name, groups = [] } = choice.seen;
      const question = askedOf(bare, asked, [...run.choices.slice(0, 1), choice]).find(
        (each) =>
          !groups.includes(each) && isPersonsField({ role, name, groups: [...groups, each] }),
      );
      if (question !== undefined) theirs.set(choice.index, question);
    }
  }
  return found.map((element) => {
    const under = theirs.get(element.index);
    return under === undefined || element.seen.under !== undefined
      ? element
      : { ...element, seen: { ...element.seen, under } };
  });
}
