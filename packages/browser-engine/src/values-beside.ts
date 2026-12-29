// Asks the page which words beside a field are the answer of a list only the person fills, so the
// agent's read hides them (values-page.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { answersBeside, type Beside, repeating, type Shown, toldIn } from "./answers-beside.ts";
import { isPersonsField } from "./guard/odd.ts";
import { BATCH, withElement } from "./links.ts";
import type { Field } from "./values.ts";

/** What a frame shows of the element a ref names. A form's field named as a property hides its own. */
interface PageNode {
  readonly nodeName: unknown;
  readonly innerText?: unknown;
  readonly getAttribute?: unknown;
}

const readBoolean = Schema.decodeUnknownSync(Schema.Boolean);

/** Whether the element `ref` names is an input that opens a list, or nothing when it went. */
async function isListInput(tab: Page, ref: string): Promise<boolean | undefined> {
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate((node: PageNode) => {
      const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA") return false;
      const said = (name: string): string => {
        const words: unknown =
          typeof node.getAttribute === "function" ? node.getAttribute(name) : null;
        return typeof words === "string" ? words.toLowerCase().trim() : "";
      };
      return (
        said("role").split(/\s+/).includes("combobox") ||
        ["list", "both"].includes(said("aria-autocomplete")) ||
        ["listbox", "true"].includes(said("aria-haspopup")) ||
        said("aria-expanded") !== ""
      );
    }),
  );
  return lookup.gone ? undefined : readBoolean(lookup.value);
}

/**
 * Whether `one` shows an answer, or nothing when it went. A button of HTML's own does something, as
 * "Open" does, while a chip is drawn as a button of another kind.
 */
async function isPicked(tab: Page, { ref, seen }: Shown): Promise<boolean | undefined> {
  if (seen.role !== "button") return true;
  // One with no ref can't be asked, so it is hidden as a field with none is.
  if (ref === undefined) return true;
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate((node: PageNode) => {
      const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
      const shows = typeof node.innerText === "string" ? node.innerText : "";
      return tag !== "BUTTON" && /[\p{L}\p{N}]/u.test(shows);
    }),
  );
  return lookup.gone ? undefined : readBoolean(lookup.value);
}

/** `one` as a field of the person's all of whose words are hidden. */
const hidden = (one: Shown): Field => ({
  ...one,
  end: one.index + 1,
  holds: "value",
  choices: [],
  hides: [one.words],
});

/** The lines beside a list of the person's, or in `told`, that show its answer. */
async function shownBeside(
  tab: Page,
  { answers, around }: Beside,
  told: readonly Shown[],
): Promise<Field[] | undefined> {
  const isAnswer = await Promise.all(answers.map((one) => isPicked(tab, one)));
  if (isAnswer.includes(undefined)) return undefined;
  const picked = answers.filter((_, at) => isAnswer[at] === true);
  return repeating([...around, ...told], picked).map(hidden);
}

/**
 * The lines of `tree` that show the answer of a list beside its input, where only the person fills
 * it, as `isTheirs` tells, or nothing when one of them went. An input with no ref can't be asked, so
 * the read alone tells.
 */
export async function besideTheirs(
  tab: Page,
  tree: string,
  isTheirs: (field: Field) => Promise<boolean | undefined>,
): Promise<Field[] | undefined> {
  const all = answersBeside(tree);
  const told = toldIn(tree);
  const found: Field[] = [];
  const ask = async (beside: Beside): Promise<Field[] | undefined> => {
    const { field } = beside;
    const asked: Field = { ...field, end: field.index + 1, holds: "value", choices: [] };
    const isList =
      field.ref === undefined
        ? field.seen.role === "combobox" && isPersonsField(field.seen)
        : await isListInput(tab, field.ref);
    const theirs = isList === true ? await isTheirs(asked) : isList;
    if (theirs === undefined) return undefined;
    return theirs ? shownBeside(tab, beside, told) : [];
  };
  for (let start = 0; start < all.length; start += BATCH) {
    for (const each of await Promise.all(all.slice(start, start + BATCH).map(ask))) {
      if (each === undefined) return undefined;
      found.push(...each);
    }
  }
  return found;
}
