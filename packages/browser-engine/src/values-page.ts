// What the person put in a field only they fill stays out of the agent's reads (README; ARCHITECTURE
// §4.4). This part asks the page what a read does not say. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { controlOf } from "./control.ts";
import { isSensitive } from "./guard/sensitive.ts";
import { BATCH, withElement } from "./links.ts";
import {
  type Field,
  fieldsOf,
  fromRead,
  hiddenIn,
  keyOf,
  possibleInputsOf,
  valueNamesOf,
} from "./values.ts";

// The tags whose value Playwright writes as their text, whatever role the page gives them.
const INPUTS = new Set(["INPUT", "TEXTAREA"]);
// The types of an input the person types no value into, whose value is no field's of theirs.
const UNTYPED = ["checkbox", "radio", "file", "submit", "button", "reset", "image", "hidden"];

/** What a page says of its fields, parsed, since the page's own code answers. */
const readFrame = Schema.decodeUnknownSync(
  Schema.Struct({
    roles: Schema.Array(Schema.String),
    values: Schema.Array(Schema.String),
    unchosen: Schema.Array(Schema.String),
  }),
);
const readHolds = Schema.decodeUnknownSync(Schema.Boolean);

/** What a frame shows of the element a ref names, which may be no input. */
interface ValueNode {
  readonly nodeName: string;
  readonly type?: string;
  readonly value?: string;
}

/**
 * Whether the element `ref` names is an input or a text area the person types in that holds a
 * value, or nothing when it went. One `kept`, found theirs before, may be of any type, as a
 * password field the page turned into a button keeps the value typed in it.
 */
async function holdsValue(tab: Page, ref: string, kept: boolean): Promise<boolean | undefined> {
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate(
      (node: ValueNode, { untyped, anyType }: { untyped: string[]; anyType: boolean }) =>
        ["INPUT", "TEXTAREA"].includes(node.nodeName.toUpperCase()) &&
        (anyType || !untyped.includes(node.type ?? "")) &&
        (node.value ?? "").replaceAll(/[\u200b\u00ad]/g, "").trim() !== "",
      { untyped: UNTYPED, anyType: kept },
    ),
  );
  return lookup.gone ? undefined : readHolds(lookup.value);
}

/** The refs found the person's in a document, each with its role and name. */
export interface Found {
  /** Every field found theirs, whose value each later read hides. */
  readonly theirs: Map<string, string>;
  /**
   * Those the guard found theirs by their own words, type or autocomplete, which take nothing from
   * the agent, rather than by a choice in them or a list with no name.
   */
  readonly guarded: Map<string, string>;
}

/**
 * Whether `field` is one only the person fills, `guard` when the guard says so of its element, or
 * nothing when its element went while it was read.
 */
async function isPersons(
  tab: Page,
  field: Field,
  found: ReadonlyMap<string, string>,
): Promise<boolean | "guard" | undefined> {
  // A field the read may show named by its value is one only while its element holds a value.
  if (field.named === true && field.ref !== undefined) {
    const holds = await holdsValue(tab, field.ref, found.get(field.ref) === keyOf(field.seen));
    if (holds !== true) return holds;
  }
  const read = fromRead(field, found);
  if (typeof read === "boolean") return read;
  const theirs = read.theirs ?? false;
  const lookup = await withElement(tab, read.ask, (element) => controlOf(element, field.seen));
  if (lookup.gone) return theirs || undefined;
  if (field.asInput === true && !INPUTS.has(lookup.value.tag.toUpperCase())) return theirs;
  return isSensitive(lookup.value) ? "guard" : theirs;
}

/** What a frame shows of an input, a text area or a list of options. */
interface FieldNode {
  readonly tagName: string;
  readonly type?: string;
  readonly value?: string;
  readonly selectedOptions?: ArrayLike<{
    readonly index: number;
    readonly value: string;
    readonly label: string;
    readonly textContent: string | null;
  }>;
  readonly getAttribute: (name: string) => string | null;
}

/** What the page says of its fields that a read does not. */
interface PageFields {
  /** The roles the page gives its inputs and text areas that take a typed value. */
  readonly roles: ReadonlySet<string>;
  /** What is in those inputs and text areas, as Playwright writes a name. */
  readonly values: ReadonlySet<string>;
  /**
   * The text of each list's chosen first option whose value is empty, the page's word for no
   * choice, as HTML's placeholder option is. A later one, or one the page greys out, may be the
   * person's choice.
   */
  readonly unchosen: ReadonlySet<string>;
}

/** `text` with its spaces run together, as Playwright writes a name (Playwright 1.65). */
const asName = (text: string) =>
  text
    .replaceAll(/[\u200b\u00ad]/g, "")
    .trim()
    .replaceAll(/\s+/g, " ");

/** `texts` as Playwright writes names, each once, with no empty one. */
const named = (texts: readonly string[]) =>
  new Set(texts.map(asName).filter((text) => text !== ""));

/** What every frame of `tab` says of its inputs, text areas and lists, in one call per frame. */
async function pageFieldsOf(tab: Page): Promise<PageFields> {
  const frames = await Promise.all(
    tab.frames().map((frame) =>
      frame
        .locator("input, textarea, select")
        .evaluateAll((nodes: FieldNode[], untyped: string[]) => {
          const typed = nodes.filter(
            (node) => node.tagName !== "SELECT" && !untyped.includes(node.type ?? ""),
          );
          const chosen = nodes.flatMap((node) => Array.from(node.selectedOptions ?? []));
          return {
            roles: typed.map((node) => node.getAttribute("role") ?? ""),
            values: typed.map((node) => node.value ?? ""),
            unchosen: chosen
              .filter((option) => option.index === 0 && option.value === "")
              .flatMap((option) => [option.label, option.textContent ?? ""]),
          };
        }, UNTYPED)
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
    unchosen: named(frames.flatMap((frame) => frame.unchosen)),
  };
}

/**
 * `tree`, read from `tab`, with what the person put in each field only they fill hidden, or nothing
 * when one of its fields went while it was read. `found` holds the refs found theirs in the
 * document, and gains those found now.
 */
export async function hideValues(
  tab: Page,
  tree: string,
  found: Found,
): Promise<string | undefined> {
  const page = await pageFieldsOf(tab);
  const fields = [
    ...fieldsOf(tree),
    ...possibleInputsOf(tree, page.roles, found.theirs),
    ...valueNamesOf(tree, page.values, page.roles),
  ];
  const theirs: Field[] = [];
  const guarded: Field[] = [];
  for (let start = 0; start < fields.length; start += BATCH) {
    const batch = fields.slice(start, start + BATCH);
    const persons = await Promise.all(batch.map((field) => isPersons(tab, field, found.theirs)));
    if (persons.includes(undefined)) return undefined;
    theirs.push(
      ...batch.filter((_, index) => persons[index] === true || persons[index] === "guard"),
    );
    guarded.push(...batch.filter((_, index) => persons[index] === "guard"));
  }
  for (const { ref, seen } of theirs) if (ref !== undefined) found.theirs.set(ref, keyOf(seen));
  for (const { ref, seen } of guarded) if (ref !== undefined) found.guarded.set(ref, keyOf(seen));
  return hiddenIn(tree, theirs, page.unchosen);
}
