// Asks the page which words beside a field are the answer of a list only the person fills, so the
// agent's read hides them (values-page.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { elementLinesOf } from "./elements.ts";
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
  readonly childNodes: ArrayLike<{ readonly nodeType: number; readonly nodeValue: string | null }>;
  readonly querySelectorAll: (each: string) => ArrayLike<Omit<LiveNode, "querySelectorAll">>;
}

/** What the page says of an input: whether it opens a list, where it ends, and what describes it. */
const readInput = Schema.decodeUnknownSync(
  Schema.Struct({
    opens: Schema.Boolean,
    top: Schema.Number,
    bottom: Schema.Number,
    describedBy: Schema.Array(Schema.String),
    invalid: Schema.Boolean,
  }),
);
type Input = ReturnType<typeof readInput>;
// An input the page can't be asked about.
const NOWHERE: Input = {
  opens: false,
  top: 0,
  bottom: Number.MAX_VALUE,
  describedBy: [],
  invalid: false,
};
const readBoolean = Schema.decodeUnknownSync(Schema.Boolean);
const readTexts = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** What the page says of the element `ref` names, or nothing when it went. */
async function inputOf(tab: Page, ref: string): Promise<Input | undefined> {
  const lookup = await withElement(tab, ref, (element) =>
    element.evaluate((node: DrawnNode) => {
      const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA")
        return { opens: false, top: 0, bottom: 0, describedBy: [], invalid: false };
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
      const box = node.getBoundingClientRect?.();
      return {
        opens,
        top: box?.top ?? 0,
        bottom: box?.bottom ?? Number.MAX_VALUE,
        describedBy: ids.filter((id) => id !== ""),
        invalid: said("aria-invalid") === "true",
      };
    }),
  );
  return lookup.gone ? undefined : readInput(lookup.value);
}

/** What the page is asked of words beside a field. */
interface Asked extends Omit<Input, "opens"> {
  readonly isButton: boolean;
  readonly isUnsure: boolean;
}

/** Whether `node` shows an answer. It runs inside the page. */
function showsAnswer(node: DrawnNode, asked: Asked): boolean {
  const shows = typeof node.innerText === "string" ? node.innerText.trim() : "";
  if (asked.isButton) {
    const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
    return tag !== "BUTTON" && /[\p{L}\p{N}]/u.test(shows);
  }
  const box = node.getBoundingClientRect?.() ?? { top: 0, bottom: Number.MAX_VALUE };
  if (asked.isUnsure && box.bottom <= asked.top) return false;
  // Some scripts put no space between the words of a sentence.
  const unspaced = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u.test(shows);
  const isLong = unspaced ? shows.length > 10 : shows.split(/\s+/).length > 3;
  const isSentence = asked.invalid || isLong || /[.!?。！？؟۔।]$/u.test(shows);
  if (isSentence && box.top >= asked.bottom) return false;
  if (!isSentence && /\p{N}/u.test(shows)) return true;
  // A form's field named as a property hides its own, so the walk out ends after a few parts.
  let up: PageNode | null | undefined = node;
  for (let steps = 0; up && steps < 8; steps += 1) {
    const id: unknown = typeof up.getAttribute === "function" ? up.getAttribute("id") : undefined;
    if (typeof id === "string" && asked.describedBy.includes(id)) return false;
    up = up.parentElement;
  }
  return true;
}

/**
 * Whether `one` shows an answer of the field `input`, or nothing when it went. A button of HTML's
 * own does something, as "Open" does, while a chip is drawn as a button of another kind. What the
 * page says describes the field is a hint, an error or a prompt, and so is a sentence under it.
 */
async function isPicked(
  tab: Page,
  { ref, seen, unsure }: Shown,
  input: Input | undefined,
): Promise<boolean | undefined> {
  // One with no ref can't be asked, so it is hidden as a field with none is.
  if (ref === undefined) return true;
  const { opens: _opens, ...about } = input ?? NOWHERE;
  const asked: Asked = {
    ...about,
    isButton: seen.role === "button",
    isUnsure: unsure === true,
  };
  const lookup = await withElement(tab, ref, (element) => element.evaluate(showsAnswer, asked));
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
            [node, ...Array.from(node.querySelectorAll("*"))]
              // A read writes a text between two elements on a line of its own.
              .flatMap(({ textContent, childNodes }) => [
                textContent,
                ...Array.from(childNodes).map((each) =>
                  each.nodeType === 3 ? each.nodeValue : "",
                ),
              ])
              .flatMap((text) => (text !== null && text.length <= 300 ? [text] : [])),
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
  readonly list?: Shown;
}

/** `beside` with the answers the page says it shows, `none` of the person's, or nothing. */
async function answeredBy(
  tab: Page,
  { field, answers, around, list, theirs: told }: Beside,
  isTheirs: IsTheirs,
): Promise<Answered | "none" | undefined> {
  const asked: Field = { ...field, end: field.index + 1, holds: "value", choices: [] };
  // An input with no ref can't be asked, so the read alone tells.
  const input = field.ref === undefined ? undefined : await inputOf(tab, field.ref);
  if (field.ref !== undefined && input === undefined) return undefined;
  const opens = input?.opens ?? (field.seen.role === "combobox" && isPersonsField(field.seen));
  const theirs = opens && (told ?? (await isTheirs(asked)));
  if (theirs === undefined) return undefined;
  if (theirs === false) return "none";
  const isAnswer = await Promise.all(answers.map((one) => isPicked(tab, one, input)));
  if (isAnswer.includes(undefined)) return undefined;
  const picked = answers.filter((_, at) => isAnswer[at] === true);
  if (picked.length === 0) return "none";
  const own = list === undefined ? {} : { list };
  return { field: asked, isGuarded: theirs === "guard", answers: picked, around, ...own };
}

/** The words and the names of `some`, each once. */
const wordsIn = (some: readonly Shown[]) => [
  ...new Set(some.flatMap(({ words, seen }) => (seen.name === "" ? [words] : [words, seen.name]))),
];

/** The parts of `chips` whose names tell what one shows, as "Remove Cedar Trust" does. */
function partsNaming(tree: string, chips: readonly Shown[]): Shown[] {
  const parts = elementLinesOf(tree).flatMap((one): Shown[] => {
    const isInside = chips.some(({ index, end }) => one.index > index && one.index < end);
    return isInside ? [{ ...one, words: one.seen.name, end: one.index + 1 }] : [];
  });
  return repeating(parts, wordsIn(chips));
}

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
  // What stands beside another field is that one's, though it reads as a message on the page does.
  const others = new Set(all.flatMap((one) => one.answers.map(({ index }) => index)));
  const messages = toldIn(tree, await liveTexts(tab)).filter(({ index }) => !others.has(index));
  const told = repeating(messages, wordsIn(answers));
  const near = found.flatMap((one) => repeating(one.around, wordsIn(one.answers)));
  const picked = new Set(answers.map(({ index }) => index));
  const chips = answers.filter(({ index, end }) => end > index + 1);
  const named = partsNaming(tree, chips);
  const byIndex = new Map(
    [...told, ...near, ...named, ...answers].map((one) => [one.index, one] as const),
  );
  return {
    lists: found.map(({ field }) => field),
    guarded: found.flatMap(({ field, isGuarded }) => (isGuarded ? [field] : [])),
    shown: [
      ...[...byIndex.values()].map((one) => hidden(one, picked.has(one.index))),
      // An open list marks the option chosen in it.
      ...found.flatMap(({ list }): Field[] =>
        list === undefined ? [] : [{ ...list, holds: "choice", choices: [] }],
      ),
    ],
  };
}
