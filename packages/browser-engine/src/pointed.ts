// A field the person points at, as they and the agent name it: by its question and its kind, never
// by what it holds, since the agent reads the form itself (ARCHITECTURE §4.2).
import { asksNothing, type ElementLine, elementLinesOf, type Seen } from "./elements.ts";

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

/** A field of a page as the person pointed at it. Its words are the page's own. */
export interface PointedField {
  /** What the page asks at it, or "" when nothing names it. */
  readonly question: string;
  /** Its role, such as "textbox". */
  readonly kind: (typeof KINDS)[number];
  /** What the group around it asks, when its own words are an answer or ask nothing alone. */
  readonly group?: string;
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
}

const CHOICES: ReadonlySet<string> = new Set(["checkbox", "radio", "switch"]);
const GROUPS: ReadonlySet<string> = new Set(["radiogroup", "group"]);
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

function questionOf({ name, beside }: Seen, shown: string | undefined): string {
  if (shown !== undefined) return cut(shown);
  return cut(asksNothing(name) ? (beside ?? name) : name);
}

/** The group's question, for an answer or a field whose own words ask nothing, as "Day". */
function groupOf({ role, name, groups = [], beside }: Seen): string | undefined {
  if (!CHOICES.has(role) && (beside !== undefined || !asksNothing(name))) return undefined;
  const group = cut(groups.at(-1) ?? "");
  return group === "" ? undefined : group;
}

/** Whether `lines` show a choice under the group at `at`, whose question it then is. */
function asksChoice(lines: readonly ElementLine[], at: number): boolean {
  const depth = lines[at]?.depth ?? 0;
  for (const { depth: here, seen } of lines.slice(at + 1)) {
    if (here <= depth) return false;
    if (CHOICES.has(seen.role)) return true;
  }
  return false;
}

/** The address of a page without its query and its place, which name no other page of a form. */
function pageOf(address: string): string {
  const url = URL.parse(address);
  return (url === null ? address : `${url.origin}${url.pathname}`).slice(0, PAGE_MOST);
}

const keyOf = ({ kind, group, question }: Omit<PointedField, "nth" | "of" | "page">) =>
  JSON.stringify([kind, group, question]);

/**
 * The fields of `tree`, a read of the page at `address`, in its order. `beside` holds, by its ref,
 * the question of each button that shows an answer, whose own name may be that answer.
 */
export function fieldsIn(
  tree: string,
  address: string,
  beside: ReadonlyMap<string, string>,
): FieldAt[] {
  const lines = elementLinesOf(tree);
  const page = pageOf(address);
  const found = lines.flatMap(({ ref, seen }, at) => {
    const kind = kindOf(seen.role);
    if (ref === undefined || kind === undefined || seen.inList === true) return [];
    if (GROUPS.has(seen.role) && (cut(seen.name) === "" || !asksChoice(lines, at))) return [];
    const group = groupOf(seen);
    const question = questionOf(seen, beside.get(ref));
    return [{ ref, said: { question, kind, ...(group === undefined ? {} : { group }) } }];
  });
  const total = new Map<string, number>();
  const count = (key: string) => {
    const now = (total.get(key) ?? 0) + 1;
    total.set(key, now);
    return now;
  };
  const counted = found.map(({ ref, said }) => ({ ref, said, nth: count(keyOf(said)) }));
  return counted.map(({ ref, said, nth }) => ({
    ref,
    field: { ...said, nth, of: total.get(keyOf(said)) ?? nth, page },
  }));
}

/**
 * The ref `fields` give the field `told`, or nothing when the page no longer shows it. One of
 * several that read the same is found only while there are as many, as nothing else tells them apart.
 */
export const fieldAgain = (fields: readonly FieldAt[], told: PointedField): string | undefined =>
  fields.find(
    ({ field }) =>
      keyOf(field) === keyOf(told) &&
      field.nth === told.nth &&
      field.of === told.of &&
      field.page === told.page,
  )?.ref;
