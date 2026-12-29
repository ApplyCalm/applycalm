// Asks the page which words beside a field are the answer of a list only the person fills, so the
// agent's read hides them (values-page.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { answersBeside, type Beside, repeating, type Shown, toldIn } from "./answers-beside.ts";
import { isPersonsField } from "./guard/odd.ts";
import { BATCH, withElement } from "./links.ts";
import { asName } from "./opens-list.ts";
import type { Field } from "./values.ts";

/** What a frame shows of the element a ref names. A form's field named as a property hides its own. */
interface PageNode {
  readonly nodeName: unknown;
  readonly innerText?: unknown;
  readonly parentElement?: PageNode | null;
  readonly getAttribute?: unknown;
}

/** What a frame shows of one that is drawn. */
interface DrawnNode extends PageNode {
  readonly getBoundingClientRect?: () => { readonly top: number; readonly bottom: number };
}

/** What a frame shows of one it tells a screen reader. */
interface LiveNode {
  readonly textContent: string | null;
  readonly querySelectorAll: (each: string) => ArrayLike<{ readonly textContent: string | null }>;
}

/** What the page says of an input: whether it opens a list, where it ends, and what describes it. */
const readInput = Schema.decodeUnknownSync(
  Schema.Struct({
    opens: Schema.Boolean,
    bottom: Schema.Number,
    describedBy: Schema.Array(Schema.String),
  }),
);
type Input = ReturnType<typeof readInput>;
const readBoolean = Schema.decodeUnknownSync(Schema.Boolean);
const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** What the page says of the element `ref` names, or nothing when it went. */
async function inputOf(tab: Page, ref: string): Promise<Input | undefined> {
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate((node: DrawnNode) => {
      const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA")
        return { opens: false, bottom: 0, describedBy: [] };
      const told = (name: string): string => {
        const words: unknown =
          typeof node.getAttribute === "function" ? node.getAttribute(name) : null;
        return typeof words === "string" ? words.trim() : "";
      };
      const said = (name: string): string => told(name).toLowerCase();
      const opens =
        said("role").split(/\s+/).includes("combobox") ||
        ["list", "both"].includes(said("aria-autocomplete")) ||
        ["listbox", "true"].includes(said("aria-haspopup")) ||
        said("aria-expanded") !== "";
      const ids = `${told("aria-describedby")} ${told("aria-errormessage")}`.split(/\s+/);
      return {
        opens,
        bottom: node.getBoundingClientRect?.().bottom ?? Number.MAX_VALUE,
        describedBy: ids.filter((id) => id !== ""),
      };
    }),
  );
  return lookup.gone ? undefined : readInput(lookup.value);
}

/**
 * Whether `one` shows an answer of the field `input`, or nothing when it went. A button of HTML's
 * own does something, as "Open" does, while a chip is drawn as a button of another kind. A hint or
 * an error is drawn under the field, and is a sentence or what the page says describes it.
 */
async function isPicked(
  tab: Page,
  { ref, seen }: Shown,
  input: Input | undefined,
): Promise<boolean | undefined> {
  // One with no ref can't be asked, so it is hidden as a field with none is.
  if (ref === undefined) return true;
  const isButton = seen.role === "button";
  const about: Omit<Input, "opens"> = input ?? { bottom: Number.MAX_VALUE, describedBy: [] };
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate(
      (node: DrawnNode, asked) => {
        const shows = typeof node.innerText === "string" ? node.innerText.trim() : "";
        if (asked.isButton) {
          const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
          return tag !== "BUTTON" && /[\p{L}\p{N}]/u.test(shows);
        }
        if ((node.getBoundingClientRect?.().top ?? 0) < asked.bottom) return true;
        if (/[.!?。！？؟۔।]$/u.test(shows) || shows.split(/\s+/).length > 3) return false;
        for (let up: PageNode | null | undefined = node; up; up = up.parentElement) {
          const id: unknown =
            typeof up.getAttribute === "function" ? up.getAttribute("id") : undefined;
          if (typeof id === "string" && asked.describedBy.includes(id)) return false;
        }
        return true;
      },
      { isButton, bottom: about.bottom, describedBy: about.describedBy },
    ),
  );
  return lookup.gone ? undefined : readBoolean(lookup.value);
}

/** The texts of the parts every frame of `tab` marks as told to a screen reader, as a read has them. */
async function liveTexts(tab: Page): Promise<ReadonlySet<string>> {
  const frames = await Promise.all(
    tab.frames().map((frame) =>
      frame
        .locator('[aria-live="polite" i], [aria-live="assertive" i]')
        .evaluateAll((nodes: LiveNode[]) =>
          nodes.flatMap((node) =>
            [node, ...Array.from(node.querySelectorAll("*"))].flatMap(({ textContent }) =>
              textContent !== null && textContent.length <= 300 ? [textContent] : [],
            ),
          ),
        )
        .then(readTexts),
    ),
  );
  return new Set(
    frames
      .flat()
      .map(asName)
      .filter((text) => text !== ""),
  );
}

/** `one` as a field of the person's all of whose words are hidden, a chip with all under it. */
const hidden = (one: Shown, isAnswer: boolean): Field => ({
  ...one,
  end: one.seen.role === "button" ? one.end : one.index + 1,
  holds: "value",
  choices: [],
  // A page may write the answer short and name the line by all of it.
  hides: [one.words, ...(isAnswer ? [one.seen.name] : [])],
});

/** Whether a field is the person's, `guard` when the guard says so, or nothing when it went. */
type IsTheirs = (field: Field) => Promise<boolean | "guard" | undefined>;

/** A list of the person's that shows an answer beside it. */
interface Answered {
  readonly field: Field;
  readonly isGuarded: boolean;
  readonly answers: readonly Shown[];
  readonly around: readonly Shown[];
}

/** `beside` with the answers the page says it shows, `none` of the person's, or nothing. */
async function answeredBy(
  tab: Page,
  { field, answers, around }: Beside,
  isTheirs: IsTheirs,
): Promise<Answered | "none" | undefined> {
  const asked: Field = { ...field, end: field.index + 1, holds: "value", choices: [] };
  // An input with no ref can't be asked, so the read alone tells.
  const input = field.ref === undefined ? undefined : await inputOf(tab, field.ref);
  if (field.ref !== undefined && input === undefined) return undefined;
  const opens = input?.opens ?? (field.seen.role === "combobox" && isPersonsField(field.seen));
  const theirs = opens && (await isTheirs(asked));
  if (theirs === undefined) return undefined;
  if (theirs === false) return "none";
  const isAnswer = await Promise.all(answers.map((one) => isPicked(tab, one, input)));
  if (isAnswer.includes(undefined)) return undefined;
  const picked = answers.filter((_, at) => isAnswer[at] === true);
  if (picked.length === 0) return "none";
  return { field: asked, isGuarded: theirs === "guard", answers: picked, around };
}

/** The words of `some`, each once. */
const wordsIn = (some: readonly Shown[]) => [...new Set(some.map(({ words }) => words))];

/** What a read hides for the lists of the person's that show an answer beside them. */
export interface Besides {
  /** Those lists. Their own names may hold the answer. */
  readonly lists: readonly Field[];
  /** Those of them the guard found the person's. */
  readonly guarded: readonly Field[];
  /** The lines that show an answer. */
  readonly shown: readonly Field[];
}

/**
 * What of `tree` shows the answer of a list beside its input, where only the person fills it, as
 * `isTheirs` tells, or nothing when a part of it went.
 */
export async function besideTheirs(
  tab: Page,
  tree: string,
  isTheirs: IsTheirs,
): Promise<Besides | undefined> {
  const all = answersBeside(tree);
  const found: Answered[] = [];
  for (let start = 0; start < all.length; start += BATCH) {
    const batch = all.slice(start, start + BATCH);
    for (const each of await Promise.all(batch.map((one) => answeredBy(tab, one, isTheirs)))) {
      if (each === undefined) return undefined;
      if (each !== "none") found.push(each);
    }
  }
  if (found.length === 0) return { lists: [], guarded: [], shown: [] };
  const answers = found.flatMap((one) => one.answers);
  const told = repeating(toldIn(tree, await liveTexts(tab)), wordsIn(answers));
  const near = found.flatMap((one) => repeating(one.around, wordsIn(one.answers)));
  const picked = new Set(answers.map(({ index }) => index));
  const byIndex = new Map([...told, ...near, ...answers].map((one) => [one.index, one]));
  return {
    lists: found.map(({ field }) => field),
    guarded: found.flatMap(({ field, isGuarded }) => (isGuarded ? [field] : [])),
    shown: [...byIndex.values()].map((one) => hidden(one, picked.has(one.index))),
  };
}
