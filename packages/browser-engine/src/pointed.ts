// A field the person points at, as they and the agent name it: by its question and its kind, never
// by what it holds, since the agent reads the form itself (ARCHITECTURE §4.2).
import { type ElementLine, elementLinesOf } from "./elements.ts";
import { asksNothing, type ListButtons } from "./said-before.ts";
import { keyPartsOf, partsOf } from "./read-line.ts";
import type { Look } from "./point-looks.ts";
import {
  beforeAnswer,
  namesFile,
  same,
  telling,
  tellsPerson,
  treeWithout,
  without,
  withoutPersonal,
  withoutShown,
} from "./point-words.ts";

const KINDS = [
  "textbox",
  "searchbox",
  "spinbutton",
  "combobox",
  "listbox",
  "slider",
  "checkbox",
  "radio",
  "switch",
  "radiogroup",
  "group",
  "button",
  "link",
] as const;
type Kind = (typeof KINDS)[number];

/** A field of a page as the person pointed at it. Its words are the page's own. */
export interface PointedField {
  /** What the page asks at it, or "" when nothing names it but what may be its answer. */
  readonly question: string;
  /** Its role, such as "textbox". */
  readonly kind: Kind;
  /** What the group around it asks, or the heading over it where several fields read the same. */
  readonly group?: string;
  /** The heading or region over it, which tells it from a field of its name on a later step. */
  readonly over?: string;
  /** Its place among the fields of the page that read the same, from 1, and how many there are. */
  readonly nth: number;
  readonly of: number;
  /** The page's address without its query, which can hold a person's words. */
  readonly page: string;
}

/** A field of a read, by the ref that read gave it. */
export interface FieldAt {
  readonly ref: string;
  readonly field: PointedField;
  /** The ref of the question it is an answer of, which is the field a point on it means. */
  readonly within?: string;
  /** The field as the page alone says it, where its words also stand in what was typed elsewhere. */
  readonly whole?: PointedField;
}

/** An element of a read that can be a field, by its ref. */
export interface Candidate {
  readonly ref: string;
  readonly role: Kind;
}

/** What the page's elements show of what they hold, by ref. One it does not tell of has no look. */
export interface Shown {
  readonly looks: ReadonlyMap<string, Look>;
  /** The first radio that answers the question of each radio, by ref. */
  readonly radios: ReadonlyMap<string, string>;
  /** What was typed into the page, and the names of its files. */
  readonly typed: readonly string[];
  /** The words of each chip the page draws with a button that takes it away. */
  readonly chips: readonly string[];
}

const CHOICES: ReadonlySet<string> = new Set(["checkbox", "radio", "switch"]);
const GROUPS: ReadonlySet<string> = new Set(["radiogroup", "group"]);
const PRESSES: ReadonlySet<string> = new Set(["button", "link"]);
// The groups that set a part of a form apart, and what else is over a part of it. A form, a dialog
// and often a region name the whole of it, so a region counts only where fields read the same.
const PARTS: ReadonlySet<string> = new Set(["radiogroup", "group", "tabpanel"]);
const OVER: ReadonlySet<string> = new Set(["heading", "region"]);
const kindOf = (role: string) => KINDS.find((kind) => kind === role);

/** The longest question a field is named by. A page can name one by a whole text. */
export const QUESTION_MOST = 200;
/** The longest page address kept. */
export const PAGE_MOST = 500;

// A read hides a value of the person's inside a name behind this (values.ts).
const HIDDEN = "[hidden]";

const cut = (words: string): string =>
  Array.from(words.replaceAll(HIDDEN, "").replaceAll(/\s+/g, " ").trim())
    .slice(0, QUESTION_MOST)
    .join("")
    .trim();

/** `words`, or "" when they tell something a person gives, as a file's name does. */
const untold = (words: string) => (tellsPerson(words) ? "" : cut(words));
/** `words` of a page's own, without what a person gives in them. */
const cleaned = (words: string) => (namesFile(words) ? "" : cut(withoutPersonal(words)));

/** The elements of `tree` that can be fields, in its order. */
export const candidatesOf = (tree: string): Candidate[] =>
  elementLinesOf(tree).flatMap(({ ref, seen }) => {
    const role = kindOf(seen.role);
    return ref === undefined || role === undefined || seen.inList === true ? [] : [{ ref, role }];
  });

/** A field of the read, as its line shows it. */
interface Line extends ElementLine {
  readonly ref: string;
  readonly kind: Kind;
}

/** The question of a press: its own words, but never those that may be an answer. */
function pressed(line: Line, look: Look, typed: readonly string[]): string {
  const { name, beside = "" } = line.seen;
  const { answers, labelled, holds, item, shown } = look;
  const told = without(name, [...holds, ...typed]);
  // What the page alone says of the button, with no words a person sees, can hold its answer.
  const own = (words: string) =>
    look.named && !labelled ? beforeAnswer(words, answers ? "" : shown) : words;
  if (!answers) return untold(own(look.named ? without(told, item) : told));
  const asks = look.named ? own(withoutShown(told, shown)) : "";
  return asksNothing(asks) ? cleaned(without(beside, typed)) : untold(asks);
}

function asked(line: Line, look: Look, typed: readonly string[]): string {
  if (PRESSES.has(line.kind)) return pressed(line, look, typed);
  const { name, beside } = line.seen;
  const own = withoutPersonal(without(name, [...look.holds, ...typed]));
  if (beside === undefined || !asksNothing(own)) return cut(own);
  return cleaned(without(beside, [...telling(look.holds), ...typed]));
}

/** The lines under the one at `at`. */
function linesUnder(lines: readonly ElementLine[], at: number): readonly ElementLine[] {
  const depth = lines[at]?.depth ?? 0;
  const under = lines.slice(at + 1);
  const end = under.findIndex((line) => line.depth <= depth);
  return end === -1 ? under : under.slice(0, end);
}

/** Whether the group at `at` is one question whose answers stand under it, and maybe one "Other". */
function asksChoice(
  lines: readonly ElementLine[],
  at: number,
  radios: ReadonlyMap<string, string>,
): boolean {
  const fields = linesUnder(lines, at).filter(({ ref, seen }) => {
    const kind = ref === undefined || seen.inList === true ? undefined : kindOf(seen.role);
    return kind !== undefined && !PRESSES.has(kind) && !GROUPS.has(kind);
  });
  const choices = fields.filter(({ seen }) => CHOICES.has(seen.role));
  if (choices.length === 0 || fields[0] !== choices[0]) return false;
  const sets = new Set(choices.flatMap(({ ref = "" }) => radios.get(ref) ?? []));
  const one = choices.some(({ seen }) => seen.role === "radio") || choices.length > 1;
  return one && sets.size <= 1 && fields.length - choices.length <= 1;
}

/** The address of a page without its query and its place, which name no other page of a form. */
function pageOf(address: string): string {
  const url = URL.parse(address);
  return (url === null ? address : `${url.origin}${url.pathname}`).slice(0, PAGE_MOST);
}

type Said = Omit<PointedField, "nth" | "of" | "page">;
/** Leaves what a person gave out of the page's own words. */
type Clean = (words: string) => string;
const keyOf = ({ kind, group, question }: Said) => JSON.stringify([kind, group, question]);

/** The heading or the region over the line at `at`. */
const overIn = (lines: readonly ElementLine[], at: number, clean: Clean): string | undefined =>
  clean(lines.slice(0, at).findLast(({ seen }) => OVER.has(seen.role))?.seen.name ?? "") ||
  undefined;

/** The name of the part of the form the line at `at` stands in. */
function groupOf(lines: readonly ElementLine[], at: number, clean: Clean): string | undefined {
  let depth = lines[at]?.depth ?? 0;
  for (const line of lines.slice(0, at).toReversed()) {
    if (line.depth >= depth) continue;
    ({ depth } = line);
    const words = PARTS.has(line.seen.role) ? clean(line.seen.name) : "";
    if (words !== "") return words;
  }
  return undefined;
}

const withGroup = (said: Said, group: string | undefined): Said =>
  group === undefined || group === said.question ? said : { ...said, group };

const counts = (all: readonly Said[]) =>
  all.reduce((total, said) => {
    const key = keyOf(said);
    return total.set(key, (total.get(key) ?? 0) + 1);
  }, new Map<string, number>());

/** The words beside the first radio of each question that no group asks, by its ref. */
function besideRadios(tree: string, firsts: ReadonlySet<string>): ReadonlyMap<string, string> {
  const answers = elementLinesOf(tree).flatMap(({ seen }) =>
    CHOICES.has(seen.role) ? [seen.name] : [],
  );
  // A field's words are looked for beside a field alone, so each stands as a list here.
  const lines = treeWithout(tree, answers)
    .split("\n")
    .map((line) => {
      const { lead = "", key = "", tail = "" } = partsOf(line) ?? {};
      const { attributes = "" } = keyPartsOf(key) ?? {};
      const ref = /\[ref=([a-z0-9]+)\]/.exec(attributes)?.[1] ?? "";
      return firsts.has(ref) ? `${lead}listbox${attributes}${tail}` : line;
    });
  const found = elementLinesOf(lines.join("\n"));
  return new Map(
    found.flatMap(({ ref = "", seen }): [string, string][] =>
      firsts.has(ref) && seen.beside !== undefined ? [[ref, seen.beside]] : [],
    ),
  );
}

/** A field as it is said, before those that read the same are counted. */
interface Told {
  readonly ref: string;
  readonly said: Said;
}

/** Each of `found` with its place among those that read the same, once what is over them is told. */
function counted(found: readonly Told[], page: string) {
  const alike = counts(found.map(({ said }) => said));
  const apart = found.map(({ ref, said }) => {
    const several = said.group === undefined && (alike.get(keyOf(said)) ?? 0) > 1;
    return { ref, said: several ? withGroup(said, said.over) : said };
  });
  const [total, soFar] = [counts(apart.map(({ said }) => said)), new Map<string, number>()];
  return apart.map(({ ref, said }): FieldAt => {
    const key = keyOf(said);
    const nth = (soFar.get(key) ?? 0) + 1;
    soFar.set(key, nth);
    return { ref, field: { ...said, nth, of: total.get(key) ?? nth, page } };
  });
}

/** The ref of the nearest of `questions` around the line at `at`. */
function askedBy(lines: readonly ElementLine[], at: number, questions: ReadonlySet<string>) {
  let depth = lines[at]?.depth ?? 0;
  for (const { ref = "", depth: here } of lines.slice(0, at).toReversed()) {
    if (here >= depth) continue;
    depth = here;
    if (questions.has(ref)) return ref;
  }
  return undefined;
}

/** What the fields of a read are, and the question each answer is of, by ref. */
interface Read {
  readonly fields: ReadonlyMap<string, PointedField>;
  readonly within: ReadonlyMap<string, string>;
}

/** The fields of `tree` as `shown` tells what each holds, with what is over them as `clean` has it. */
function readOf(tree: string, page: string, shown: Shown, clean: Clean): Read {
  const { looks, typed: all, radios, chips } = shown;
  const typed = telling(all);
  const held = [...looks.values()].flatMap(({ holds }) => holds);
  const bare = treeWithout(tree, [...all, ...held, ...chips]);
  const lists: ListButtons = new Map(
    [...looks].flatMap(([ref, { answers }]) => (answers ? [[ref, false]] : [])),
  );
  const lines = elementLinesOf(bare, lists);
  const found = lines.flatMap((line, at) => {
    const kind = kindOf(line.seen.role);
    if (line.ref === undefined || kind === undefined || line.seen.inList === true) return [];
    return [{ at, line: { ...line, ref: line.ref, kind } }];
  });
  const isQuestion = ({ at, line: { kind, seen } }: { at: number; line: Line }) =>
    GROUPS.has(kind) && clean(seen.name) !== "" && asksChoice(lines, at, radios);
  const questions = new Set(found.flatMap((one) => (isQuestion(one) ? [one.line.ref] : [])));
  const within = new Map(
    found.flatMap(({ at, line: { ref, kind } }): [string, string][] => {
      const asks = CHOICES.has(kind) ? askedBy(lines, at, questions) : undefined;
      return asks === undefined ? [] : [[ref, asks]];
    }),
  );
  const firstOf = (ref: string) => within.get(ref) ?? radios.get(ref) ?? ref;
  const beside = besideRadios(bare, new Set(radios.values()));
  const questionOf = (line: Line): string => {
    const look = looks.get(line.ref);
    if (GROUPS.has(line.kind)) return clean(line.seen.name);
    if (line.kind === "radio") return cleaned(without(beside.get(line.ref) ?? "", typed));
    return look === undefined ? "" : asked(line, look, typed);
  };
  const told = found.flatMap(({ at, line }): Told[] => {
    if (GROUPS.has(line.kind) && !questions.has(line.ref)) return [];
    if (firstOf(line.ref) !== line.ref) return [];
    const said = withGroup(
      { question: questionOf(line), kind: line.kind },
      groupOf(lines, at, clean),
    );
    const over = overIn(lines, at, clean);
    return [{ ref: line.ref, said: over === undefined ? said : { ...said, over } }];
  });
  const each = new Map(counted(told, page).map((one) => [one.ref, one.field]));
  const fields = found.flatMap(({ line: { ref } }): [string, PointedField][] => {
    const field = each.get(firstOf(ref));
    return field === undefined ? [] : [[ref, field]];
  });
  return { fields: new Map(fields), within };
}

/**
 * The fields of `tree`, a read of the page at `address`, in its order, as `shown` tells what each
 * holds. An answer is no field of its own: a point on it means the question it answers.
 */
export function fieldsIn(tree: string, address: string, shown: Shown): FieldAt[] {
  const page = pageOf(address);
  const held = [...shown.looks.values()].flatMap(({ holds }) => holds);
  const [given, answers] = [telling(shown.typed), telling(held)];
  // The page's own words can say an answer of a list too, unless they say nothing else.
  const clean = (words: string) =>
    answers.some((answer) => same(answer, words)) ? "" : cleaned(without(words, given));
  const { fields, within } = readOf(tree, page, shown, clean);
  const alone = readOf(tree, page, { ...shown, typed: [] }, cleaned).fields;
  return [...fields].map(([ref, field]): FieldAt => {
    const [asks, whole] = [within.get(ref), alone.get(ref)];
    return {
      ref,
      field,
      ...(asks === undefined ? {} : { within: asks }),
      ...(whole === undefined || isSame(whole, field) ? {} : { whole }),
    };
  });
}

/** Whether two fields read the same, under the same heading of the same page. */
const isSame = (one: PointedField, other: PointedField) =>
  keyOf(one) === keyOf(other) && one.over === other.over && one.page === other.page;

/**
 * The ref `fields` give the field `told`, or nothing when that is not certain: the page no longer
 * shows it, names it by nothing, or shows several that read the same. Words of its question may
 * have been typed into another field since, so with no other field like it, the page's own count.
 */
export function fieldAgain(fields: readonly FieldAt[], told: PointedField): string | undefined {
  if (told.question === "" || told.of > 1) return undefined;
  const now = fields.find(({ field }) => isSame(field, told));
  if (now !== undefined) return now.field.of === 1 ? now.ref : undefined;
  const then = fields.find(({ whole }) => whole !== undefined && isSame(whole, told));
  return then?.whole?.of === 1 ? then.ref : undefined;
}
