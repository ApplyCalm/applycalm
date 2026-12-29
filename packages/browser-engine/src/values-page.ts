// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4). This part asks the page what a read does not say. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, Page } from "playwright-core";
import { answersInside } from "./answers-inside.ts";
import { elementLinesOf } from "./elements.ts";
import { onlyTheirs } from "./guard/act.ts";
import type { Labelled } from "./labelled.ts";
import { controlOfRef } from "./labelled-control.ts";
import { BATCH, withElement } from "./links.ts";
import { captionsOf } from "./list-captions.ts";
import { type Found, followMarks, mark, markCaption, overTheirs } from "./marks.ts";
import { asName } from "./opens-list.ts";
import { isAnswer } from "./unpicked.ts";
import {
  type Field,
  fieldsOf,
  fromRead,
  hiddenIn,
  keyOf,
  LISTS,
  possibleInputsOf,
  valueNamesOf,
  withHolders,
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
const readHolds = Schema.decodeUnknownSync(
  Schema.Struct({ holds: Schema.Boolean, shows: Schema.String }),
);
const readIsInput = Schema.decodeUnknownSync(Schema.Boolean);

/** What a frame shows of the element a ref names, which may be no input. */
interface ValueNode {
  readonly nodeName: string;
  readonly type?: string;
  readonly value?: string;
  readonly textContent: string | null;
}

/**
 * Whether the element `ref` names, that of `field`, is an input or a text area the person types in
 * that holds a value, or a list the page draws that is named by the answer it shows, or nothing when
 * it went. One `kept`, found theirs before, may be of any type, as a password field the page turned
 * into a button keeps the value typed in it.
 */
async function holdsValue(
  tab: Page,
  ref: string,
  { field, kept }: { readonly field: Field; readonly kept: boolean },
): Promise<boolean | undefined> {
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate(
      (node: ValueNode, { untyped, anyType }: { untyped: string[]; anyType: boolean }) => {
        const tag = node.nodeName.toUpperCase();
        const isInput = ["INPUT", "TEXTAREA"].includes(tag);
        const value = (node.value ?? "").replaceAll(/[\u200b\u00ad]/g, "").trim();
        return {
          holds: isInput && (anyType || !untyped.includes(node.type ?? "")) && value !== "",
          // The options of a <select> are no answer.
          shows: isInput || tag === "SELECT" ? "" : (node.textContent ?? ""),
        };
      },
      { untyped: UNTYPED, anyType: kept },
    ),
  );
  if (lookup.gone) return undefined;
  const { holds, shows } = readHolds(lookup.value);
  const { name, role } = field.seen;
  // A name has a space between two blocks of the page, where their text has none.
  const [said, own] = [shows, name].map((text) => asName(text).replaceAll(/\s/g, ""));
  const isAnswered = LISTS.has(role) && isAnswer(name) && (said ?? "").includes(own ?? name);
  return isAnswered || (holds && field.drawn !== true);
}

/**
 * Whether `field` is one only the person fills, `guard` when the guard says so of its element, or
 * nothing when its element went while it was read. `shown` is what the guard reads of each element.
 */
async function isPersons(
  tab: Page,
  field: Field,
  found: Found,
  shown: Labelled["seen"],
): Promise<boolean | "guard" | undefined> {
  // A field the read may show named by its value is one only while its element holds a value.
  if (field.named === true && field.ref !== undefined) {
    const kept = found.theirs.get(field.ref) === keyOf(field.seen);
    const holds = await holdsValue(tab, field.ref, { field, kept });
    if (holds !== true) return holds;
  }
  const read = fromRead(field, found.theirs);
  if (typeof read === "boolean") return read;
  const [ref, theirs] = [read.ask, read.theirs ?? false];
  const seen = shown.get(ref) ?? field.seen;
  const lookup = await withElement(tab, ref, async (element) => {
    const control = await controlOfRef(tab, ref, element, seen);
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
    const lookups = await Promise.all(batch.map((ref) => withElement(tab, ref, placeholdersOf)));
    for (const [index, lookup] of lookups.entries()) {
      if (lookup.gone) return undefined;
      unchosen.set(batch[index] ?? "", named(readTexts(lookup.value)));
    }
  }
  return unchosen;
}

/**
 * `unchosen` with the names of the inputs inside each list of `theirs`, which say what a list asks
 * and never its answer, or nothing when one of them went.
 */
async function withInputs(
  tab: Page,
  { tree, theirs }: { readonly tree: string; readonly theirs: readonly Field[] },
  unchosen: ReadonlyMap<string, ReadonlySet<string>>,
): Promise<ReadonlyMap<string, ReadonlySet<string>> | undefined> {
  const answers = answersInside(tree);
  const all = new Map(unchosen);
  const lines = elementLinesOf(tree).filter(({ index }) => answers.has(index));
  const asked = theirs.flatMap(({ index, end, ref: list, seen }) =>
    list === undefined || !LISTS.has(seen.role)
      ? []
      : lines.flatMap(({ index: at, ref, seen: { name } }) =>
          ref === undefined || at <= index || at >= end ? [] : [{ list, ref, name }],
        ),
  );
  for (let start = 0; start < asked.length; start += BATCH) {
    const batch = asked.slice(start, start + BATCH);
    const lookups = await Promise.all(
      batch.map(({ ref }) =>
        withElement(tab, ref, (element) =>
          element.evaluate(
            (node: ValueNode, tags: string[]) => tags.includes(node.nodeName.toUpperCase()),
            [...INPUTS],
          ),
        ),
      ),
    );
    for (const [at, lookup] of lookups.entries()) {
      if (lookup.gone) return undefined;
      const { list = "", name = "" } = batch[at] ?? {};
      if (readIsInput(lookup.value)) all.set(list, new Set([...(all.get(list) ?? []), name]));
    }
  }
  return all;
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
  const fields = [
    ...fieldsOf(tree),
    ...possibleInputsOf(tree, page.roles, found.theirs),
    ...valueNamesOf(tree, page.values, page.roles),
  ];
  const marked: Field[] = [];
  const guarded: Field[] = [];
  for (let start = 0; start < fields.length; start += BATCH) {
    const batch = fields.slice(start, start + BATCH);
    const persons = await Promise.all(batch.map((field) => isPersons(tab, field, found, shown)));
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
  const theirs = [...withHolders(fields, marked), ...captions];
  const chosen = await unchosenOf(tab, theirs);
  const unchosen = chosen && (await withInputs(tab, { tree, theirs }, chosen));
  if (unchosen === undefined) return undefined;
  for (const { ref, seen } of theirs) if (ref !== undefined) found.theirs.set(ref, keyOf(seen));
  for (const { ref, seen } of guarded) if (ref !== undefined) found.guarded.set(ref, keyOf(seen));
  for (const { ref, seen } of captions) if (ref !== undefined) found.captions.set(ref, keyOf(seen));
  return hiddenIn(tree, theirs, unchosen);
}
