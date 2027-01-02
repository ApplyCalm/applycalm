// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4). This part asks the page what a read does not say. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, Page } from "playwright-core";
import { answersInside, type Inside } from "./answers-inside.ts";
import type { Seen } from "./elements.ts";
import { onlyTheirs } from "./guard/act.ts";
import type { Labelled } from "./labelled.ts";
import { controlIn, type Judging } from "./labelled-control.ts";
import { BATCH, withElement } from "./links.ts";
import { captionsOf } from "./list-captions.ts";
import {
  boxRefs,
  type Found,
  followMarks,
  looseTexts,
  mark,
  markCaption,
  overTheirs,
  noteOpen,
  openBefore,
} from "./marks.ts";
import { asName } from "./opens-list.ts";
import { lookOn, mayBeBox, textsInBox } from "./text-box.ts";
import { DIGIT, isAnswerIn, isAskedApart, WORDS } from "./unpicked.ts";
import { besideTheirs } from "./values-beside.ts";
import {
  type Field,
  fieldsOf,
  fromRead,
  hiddenIn,
  keyOf,
  LISTS,
  possibleInputsOf,
  turnedOf,
  valueNamesOf,
  withHolders,
  withoutTexts,
} from "./values.ts";

// The tags whose value Playwright writes as their text, whatever role the page gives them.
const INPUTS = new Set(["INPUT", "TEXTAREA"]);
// The types of an input the person types no value into, whose value is no field's of theirs.
const UNTYPED = ["checkbox", "radio", "file", "submit", "button", "reset", "image", "hidden"];
// The types of an input whose value Playwright does not write as its text, whatever role the page
// gives it (Playwright 1.65). A password field the page made a button still shows its value.
const VALUELESS = ["checkbox", "radio", "file"];

/** What a page says of its fields, parsed, since the page's own code answers. */
const readFrame = Schema.decodeUnknownSync(
  Schema.Struct({
    roles: Schema.Array(Schema.String),
    values: Schema.Array(Schema.String),
  }),
);
const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));
// The roles a box the page builds itself may have, as Playwright looks for them.
const BOX_ROLES = ["combobox", "searchbox", "spinbutton", "textbox"] as const;
const readShown = Schema.decodeUnknownSync(
  Schema.Struct({
    typed: Schema.optional(Schema.String),
    shows: Schema.String,
    holdsInput: Schema.optional(Schema.Boolean),
  }),
);

/** What a frame shows of the element a ref names. A form's field named as a property hides its own. */
interface ValueNode {
  readonly nodeName: unknown;
  readonly type?: unknown;
  readonly value?: unknown;
  readonly innerText?: unknown;
  readonly querySelectorAll?: (which: string) => Iterable<ValueNode>;
}

/**
 * What the page shows of the element `ref` names: what the person typed in an input or a text area,
 * or the words of another element, but for those of its buttons and options, and whether an input
 * stands in it. One `kept`, found theirs before, may be of any type, as a password field the page
 * turned into a button keeps the value typed in it.
 */
const shownBy = (tab: Page, ref: string, kept: boolean) =>
  withElement(tab, ref, async (element) =>
    readShown(
      await element.evaluate(
        (node: ValueNode, { untyped, anyType }: { untyped: string[]; anyType: boolean }) => {
          const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
          if (tag === "SELECT") return { typed: "", shows: "" };
          const textOf = ({ innerText }: ValueNode) =>
            typeof innerText === "string" ? innerText : "";
          if (["INPUT", "TEXTAREA"].includes(tag)) {
            const isTyped =
              anyType || typeof node.type !== "string" || !untyped.includes(node.type);
            return {
              typed: isTyped && typeof node.value === "string" ? node.value : "",
              shows: "",
            };
          }
          const inside = (which: string): ValueNode[] =>
            typeof node.querySelectorAll === "function" ? [...node.querySelectorAll(which)] : [];
          const shows = inside("button, [role=button], [role=option]").reduce(
            (text, one) => text.replace(textOf(one), ""),
            textOf(node),
          );
          const holdsInput = inside("input:not([type=hidden]), textarea").length > 0;
          return { shows, holdsInput };
        },
        { untyped: UNTYPED, anyType: kept },
      ),
    ),
  );

const spaceless = (text: string) => asName(text).replaceAll(/\s/g, "");

/**
 * Whether the name of `field` is its value: that of an input that holds one, or the answer of a list
 * the page draws, by its words on the page or the names `inside` it, by its place. An answer it
 * shows in other words is told by a name that is no question either. Nothing when its element went.
 */
async function namesValue(
  tab: Page,
  { field, inside }: { readonly field: Field; readonly inside: ReadonlyMap<number, Set<string>> },
  kept: boolean,
): Promise<boolean | undefined> {
  const { ref = "", seen, index } = field;
  const lookup = await shownBy(tab, ref, kept);
  if (lookup.gone) return undefined;
  const { typed, shows, holdsInput } = lookup.value;
  if (typed !== undefined) return asName(typed) !== "" && field.shows !== true;
  if (!LISTS.has(seen.role) || !isAnswerIn(seen.name, seen)) return false;
  if (WORDS.test(shows) && spaceless(shows).includes(spaceless(seen.name))) return true;
  // An input in a list is named by what the list asks, and so is the list then.
  if (holdsInput === true) return false;
  if (DIGIT.test(seen.name) || inside.get(index)?.has(seen.name) === true) return true;
  // The read leaves out only the text that is the name, unless the page changed since.
  if (field.shows !== true) return WORDS.test(shows);
  return isAskedApart(seen) && isAnswerIn(shows, seen);
}

/**
 * `fields`, each once, and those that may be named by their value only where the page says they are,
 * or where they are a box the page builds itself that holds text, or nothing when one of them went.
 */
async function withNames(
  tab: Page,
  { fields, inside }: { readonly fields: readonly Field[]; readonly inside: readonly Inside[] },
  found: Found,
): Promise<Field[] | undefined> {
  const settled = fields.filter((field) => field.named !== true);
  const at = new Map(settled.map((field, place) => [field.index, place]));
  const names = new Map<number, Set<string>>();
  for (const { list, seen } of inside)
    names.set(list, (names.get(list) ?? new Set()).add(seen.name));
  const named = fields.filter((field) => field.named === true);
  for (let start = 0; start < named.length; start += BATCH) {
    const batch = named.slice(start, start + BATCH);
    const answers = await Promise.all(
      batch.map(async (field) => {
        if (field.ref === undefined) return true;
        const kept = found.theirs.get(field.ref) === keyOf(field.seen);
        const isNamed = await namesValue(tab, { field, inside: names }, kept);
        return isNamed === false && mayBeBox(field.seen.role)
          ? holdsText(tab, field, found)
          : isNamed;
      }),
    );
    if (answers.includes(undefined)) return undefined;
    for (const [each, { named: _named, ...box }] of batch.entries())
      if (answers[each] === "text" && !at.has(box.index)) settled.push(box);
    for (const field of batch.filter((_, each) => answers[each] === true)) {
      // A list that also shows a value stands among the fields already.
      const place = at.get(field.index);
      const plain = place === undefined ? undefined : settled[place];
      if (place === undefined || plain === undefined) settled.push(field);
      else settled[place] = { ...plain, named: true };
    }
  }
  return settled;
}

/** `text` where `field` is a box the page builds itself that holds some, or nothing when it went. */
async function holdsText(
  tab: Page,
  { ref = "", seen }: Field,
  found: Found,
): Promise<"text" | false | undefined> {
  const lookup = await withElement(tab, ref, lookOn);
  if (lookup.gone) return undefined;
  noteOpen(found, seen, lookup.value.openParts);
  const texts = textsInBox(lookup.value, [seen.role], openBefore(found, ref, seen));
  return texts.length > 0 ? "text" : false;
}

/** Whether the element `ref` names still has the role and the name the read shows. */
async function isNamedSo(tab: Page, ref: string, { role, name }: Seen): Promise<boolean> {
  const known = BOX_ROLES.find((one) => one === role);
  if (known === undefined || name === "") return false;
  const named = tab.getByRole(known, { name, exact: true });
  return (await tab.locator(`aria-ref=${ref}`).and(named).count()) === 1;
}

/**
 * `theirs`, each box the page builds itself with the texts in it, by which the read hides its name,
 * or nothing when one went. `boxes` holds the refs of those found theirs before, in any role by now,
 * and `found` gains the places to write in of each.
 */
async function withTexts(
  tab: Page,
  theirs: readonly Field[],
  found: Found,
  boxes: ReadonlySet<string>,
): Promise<Field[] | undefined> {
  const all: (Field | undefined)[] = [];
  for (let start = 0; start < theirs.length; start += BATCH)
    all.push(
      ...(await Promise.all(
        theirs.slice(start, start + BATCH).map(async (field) => {
          const { ref, seen, holds } = field;
          const isBox = ref !== undefined && (mayBeBox(seen.role) || boxes.has(ref));
          if (!isBox || holds !== "value") return field;
          const roles = boxes.has(ref) ? [seen.role, "textbox"] : [seen.role];
          const lookup = await withElement(tab, ref, lookOn);
          if (lookup.gone) return undefined;
          noteOpen(found, seen, lookup.value.openParts);
          const texts = textsInBox(lookup.value, roles, openBefore(found, ref, seen));
          if (texts.length === 0) return field;
          // Its name may hold what stood in it at the read, which the page does not tell any more.
          const isSame = await isNamedSo(tab, ref, seen);
          return { ...field, texts, ...(isSame ? {} : { renamed: true as const }) };
        }),
      )),
    );
  return all.includes(undefined) ? undefined : all.flatMap((field) => field ?? []);
}

/**
 * Whether `field` is one only the person fills, `guard` when the guard says so of its element, or
 * nothing when its element went while it was read. `shown` is what the guard reads of each element.
 */
async function isPersons(
  judging: Judging,
  field: Field,
  found: Found,
  shown: Labelled["seen"],
): Promise<boolean | "guard" | undefined> {
  const read = fromRead(field, found.theirs);
  const { tab } = judging;
  if (typeof read === "boolean") return read;
  const [ref, theirs] = [read.ask, read.theirs ?? false];
  const seen = shown.get(ref) ?? field.seen;
  const lookup = await withElement(tab, ref, async (element) => {
    const control = await controlIn(judging, ref, element, seen);
    if (field.asInput === true && !INPUTS.has(control.tag.toUpperCase())) return theirs;
    if (!onlyTheirs(control) && !(await overTheirs(found, element, control))) return theirs;
    await mark(found, { ref, seen, read: control }, element);
    return "guard";
  });
  return lookup.gone ? theirs || undefined : lookup.value;
}

/** What a frame shows of an input or a text area. */
interface FieldNode {
  readonly type?: string;
  readonly value?: string;
  readonly getAttribute: (name: string) => string | null;
}

/** What a frame shows of the chosen options of the element a ref names, which may be no list. */
interface ListNode {
  readonly nodeName: unknown;
  readonly selectedOptions?: ArrayLike<{
    readonly index: number;
    readonly value: string;
    readonly label: string;
    readonly textContent: string | null;
  }>;
}

/** What the page says of its fields that a read does not. */
interface PageFields {
  /** The roles the page gives its inputs and text areas that take a typed value. */
  readonly roles: ReadonlySet<string>;
  /** What is in those inputs and text areas, as Playwright writes a name. */
  readonly values: ReadonlySet<string>;
}

/** `texts` as Playwright writes names, each once, with no empty one. */
const named = (texts: readonly string[]) =>
  new Set(texts.map(asName).filter((text) => text !== ""));

/** What every frame of `tab` says of its inputs and text areas, in one call per frame. */
async function pageFieldsOf(tab: Page): Promise<PageFields> {
  const kinds = { untyped: UNTYPED, valueless: VALUELESS };
  const frames = await Promise.all(
    tab.frames().map((frame) =>
      frame
        .locator("input, textarea")
        .evaluateAll((nodes: FieldNode[], { untyped, valueless }: typeof kinds) => {
          const shown = nodes.filter((node) => !valueless.includes(node.type ?? ""));
          const typed = nodes.filter((node) => !untyped.includes(node.type ?? ""));
          return {
            roles: shown.map((node) => node.getAttribute("role") ?? ""),
            values: typed.map((node) => node.value ?? ""),
          };
        }, kinds)
        .then(readFrame),
    ),
  );
  return {
    roles: new Set(
      frames
        .flatMap((frame) => frame.roles.flatMap((role) => role.toLowerCase().split(/\s+/)))
        .filter((role) => role !== ""),
    ),
    values: named(frames.flatMap((frame) => frame.values)),
  };
}

/** The text of the chosen first option of `element` whose value is empty, when it is a <select>. */
const placeholdersOf = (element: ElementHandle) =>
  // A form's field named as a property hides the form's own, so only a <select> is asked.
  element.evaluate((node: ListNode) =>
    typeof node.nodeName === "string" && node.nodeName.toUpperCase() === "SELECT"
      ? Array.from(node.selectedOptions ?? [])
          .filter((option) => option.index === 0 && option.value === "")
          .flatMap((option) => [option.label, option.textContent ?? ""])
      : [],
  );

/**
 * By its ref, the text of the chosen first option whose value is empty of each field of `theirs`
 * that takes a value, the list's own word for no choice, as HTML's placeholder option is, or
 * nothing when one went. A later one, or one the page greys out, may be the person's choice.
 */
async function unchosenOf(
  tab: Page,
  theirs: readonly Field[],
): Promise<Map<string, ReadonlySet<string>> | undefined> {
  const refs = [
    ...new Set(
      theirs.flatMap(({ ref, holds }) => (ref !== undefined && holds === "value" ? [ref] : [])),
    ),
  ];
  const unchosen = new Map<string, ReadonlySet<string>>();
  for (let start = 0; start < refs.length; start += BATCH) {
    const batch = refs.slice(start, start + BATCH);
    const lookups = await Promise.all(
      batch.map(async (ref) => ({ ref, lookup: await withElement(tab, ref, placeholdersOf) })),
    );
    for (const { ref, lookup } of lookups) {
      if (lookup.gone) return undefined;
      unchosen.set(ref, named(readTexts(lookup.value)));
    }
  }
  return unchosen;
}

/**
 * The places of those of `inside`, the parts of the person's lists, whose names are answers, or
 * nothing when one of them went. A field in a list is named by what it asks, unless its value is its
 * name, and a button that shows a sign alone by what it does. One with no ref can't be asked.
 */
async function answersOf(tab: Page, inside: readonly Inside[]): Promise<Set<number> | undefined> {
  const answers = new Set<number>();
  for (let start = 0; start < inside.length; start += BATCH) {
    const batch = inside.slice(start, start + BATCH);
    const isPicked = await Promise.all(
      batch.map(async ({ ref, seen: { role, name } }) => {
        if (ref === undefined) return true;
        const lookup = await shownBy(tab, ref, false);
        if (lookup.gone) return undefined;
        const { typed, shows } = lookup.value;
        if (typed !== undefined) return asName(typed) === name;
        return role !== "button" || WORDS.test(shows);
      }),
    );
    if (isPicked.includes(undefined)) return undefined;
    for (const { index } of batch.filter((_, at) => isPicked[at] === true)) answers.add(index);
  }
  return answers;
}

/** Marks the button of each of `captions`, to know it by once its page renames it, or tells one went. */
async function keepCaptions(tab: Page, captions: readonly Field[], found: Found): Promise<boolean> {
  for (let start = 0; start < captions.length; start += BATCH) {
    const lookups = await Promise.all(
      captions
        .slice(start, start + BATCH)
        .flatMap(({ ref, seen, hides }) =>
          ref === undefined
            ? []
            : [
                withElement(tab, ref, (element) =>
                  markCaption(found, { ref, seen, answers: new Set(hides) }, element),
                ),
              ],
        ),
    );
    if (lookups.some(({ gone }) => gone)) return false;
  }
  return true;
}

/** The refs of the fields with no name whose page says around them what they ask. */
const saidAround = (shown: Labelled["seen"]): ReadonlySet<string> =>
  new Set(
    [...shown].flatMap(([ref, { name, beside, under, groups = [] }]) =>
      name === "" && (beside !== undefined || under !== undefined || groups.length > 0)
        ? [ref]
        : [],
    ),
  );

/**
 * `tree`, read from `tab`, with what the person put in each field only they fill hidden, or nothing
 * when one of its fields went while it was read. `found` holds the refs found theirs in the
 * document, and gains those found now.
 */
export async function hideValues(
  tab: Page,
  { tree, seen: shown }: Labelled,
  found: Found,
): Promise<string | undefined> {
  const page = await pageFieldsOf(tab);
  await followMarks(tab, shown, found);
  const inside = answersInside(tree);
  const boxes = boxRefs(found);
  const turned = turnedOf(tree, boxes);
  const isTurned = ({ index }: Field) => turned.some((one) => one.index === index);
  const shows = [...fieldsOf(tree), ...possibleInputsOf(tree, page.roles, found.theirs)];
  const may = [
    ...turned,
    ...shows.filter((field) => !isTurned(field)),
    ...valueNamesOf(tree, page.values, page.roles, saidAround(shown)),
  ];
  const fields = await withNames(tab, { fields: may, inside }, found);
  if (fields === undefined) return undefined;
  const judging: Judging = { tab, blocks: new Map() };
  const marked: Field[] = [];
  const guarded: Field[] = [];
  for (let start = 0; start < fields.length; start += BATCH) {
    const batch = fields.slice(start, start + BATCH);
    const persons = await Promise.all(
      batch.map((field) => isPersons(judging, field, found, shown)),
    );
    if (persons.includes(undefined)) return undefined;
    marked.push(
      ...batch.filter((_, index) => persons[index] === true || persons[index] === "guard"),
    );
    guarded.push(...batch.filter((_, index) => persons[index] === "guard"));
  }
  const captions = await captionsOf(tab, { tree, seen: shown }, found.captions);
  if (captions === undefined) return undefined;
  if (!(await keepCaptions(tab, captions, found))) return undefined;
  guarded.push(...captions);
  const withText = await withTexts(tab, withHolders(fields, marked), found, boxes);
  if (withText === undefined) return undefined;
  const theirs = [...withText, ...captions];
  const unchosen = await unchosenOf(tab, theirs);
  if (unchosen === undefined) return undefined;
  const places = new Set(theirs.map(({ index }) => index));
  const answers = await answersOf(
    tab,
    inside.filter(({ list }) => places.has(list)),
  );
  if (answers === undefined) return undefined;
  const beside = await besideTheirs(tab, tree, (field) => isPersons(judging, field, found, shown));
  if (beside === undefined) return undefined;
  // A list whose field also holds a value stands among the others already.
  theirs.push(...beside.lists.filter(({ index }) => !places.has(index)));
  guarded.push(...beside.guarded);
  for (const { ref, seen } of theirs) if (ref !== undefined) found.theirs.set(ref, keyOf(seen));
  for (const { ref, seen } of guarded) if (ref !== undefined) found.guarded.set(ref, keyOf(seen));
  for (const { ref, seen } of captions) if (ref !== undefined) found.captions.set(ref, keyOf(seen));
  const hidden = hiddenIn(tree, [...theirs, ...beside.shown], unchosen, answers);
  return withoutTexts(hidden, await looseTexts(found, shown));
}
