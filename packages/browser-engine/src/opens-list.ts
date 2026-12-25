// Whether a button's own marks say that it opens a list box, as a field that shows its answer on a
// button does, and what the read shows beside such a button, as it shows beside a field. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, Page } from "playwright-core";
import { type Seen, withLists } from "./elements.ts";
import { BATCH, withElement } from "./links.ts";
import { type Kit, kitOnPage } from "./written.ts";

/** What the page says of a button. */
const Marks = Schema.Struct({
  opens: Schema.Boolean,
  /** Whether the page names the button by more than it shows, which may be the answer it holds. */
  named: Schema.Boolean,
  /** Whether the page kept any of this from the walk, so the button may open a list all the same. */
  unread: Schema.Boolean,
  /** What the button holds, and the words of each label of its own that stands outside it. */
  shown: Schema.String,
  labels: Schema.Array(Schema.String),
});
export type Marks = typeof Marks.Type;
const readMarks = Schema.decodeUnknownSync(Marks);
export const readEachMarks = Schema.decodeUnknownSync(Schema.Array(Marks));

/** Gives, on the page, what tells the marks of a button. */
export function marksOnPage({
  call,
  idRefs,
  labelledBy,
  listOf,
  state,
}: Kit): (node: unknown) => Marks {
  const said = (element: unknown, name: string): string[] => {
    const words = call("Element", "getAttribute", element, name);
    return typeof words === "string" ? words.toLowerCase().split(/\s+/) : [];
  };
  const textOf = (element: unknown): string => {
    const text = call("Node", "textContent", element);
    return typeof text === "string" ? text.trim() : "";
  };
  const squashed = (element: unknown): string =>
    textOf(element).replaceAll(/\s/g, "").toLowerCase();
  return (node) => {
    // "true" says a menu, whose items are commands.
    const opens =
      said(node, "aria-haspopup").includes("listbox") ||
      ["aria-controls", "aria-owns"]
        .flatMap((name) => idRefs(node, name))
        .filter((named) => named !== null && named !== undefined)
        .some((named) => said(named, "role").includes("listbox"));
    const button = call("Element", "localName", node) === "button";
    const labels = [
      ...labelledBy(node),
      ...(button ? listOf(call("HTMLButtonElement", "labels", node)) : []),
    ].filter((label) => label !== null && label !== undefined);
    const words = [said(node, "aria-label").join(""), ...labels.map((at) => squashed(at))];
    return {
      opens,
      named: words.some((one) => !squashed(node).includes(one)),
      unread: state.unread,
      shown: textOf(node),
      labels: labels
        .filter((at) => call("Node", "contains", node, at) !== true)
        .map((at) => textOf(at)),
    };
  };
}

export async function marksOf(element: ElementHandle): Promise<Marks> {
  const kit = await element.evaluateHandle(kitOnPage);
  const held: { dispose(): Promise<void> }[] = [kit];
  try {
    const marks = await kit.evaluateHandle(marksOnPage);
    held.push(marks);
    return readMarks(await element.evaluate((node, tell) => tell(node), marks));
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}

/** Whether `marks`, all read, say that the button opens a list. */
const surelyOpens = ({ opens, unread }: Marks): boolean => opens && !unread;

/** `text` with its spaces run together, as Playwright writes a name (Playwright 1.65). */
export const asName = (text: string): string =>
  text
    .replaceAll(/[\u200b\u00ad]/g, "")
    .trim()
    .replaceAll(/\s+/g, " ");

const WORD = /[\p{L}\p{M}\p{N}]/u;
/** Whether `name` starts with `label` and then a new word, or is that label. */
const startsWith = (name: string, label: string): boolean =>
  WORD.test(label) && name.startsWith(label) && !WORD.test(name.charAt(label.length));

/** The label at the start of `name`, which holds nothing of what the button shows, or nothing. */
export function labelIn(name: string, { shown, labels }: Marks): string | undefined {
  const value = asName(shown);
  return labels
    .map(asName)
    .find((label) => startsWith(name, label) && (value === "" || !label.includes(value)));
}

/**
 * How the search for a question takes the button named `name`: by the words of its name before the
 * answer it shows, or by whether the page names it by more than that answer.
 */
export function askedBy(name: string, marks: Marks): boolean | string {
  if (!marks.named) return false;
  const value = asName(marks.shown);
  const at = value === "" ? -1 : name.indexOf(value);
  const label = labelIn(name, marks) ?? name.slice(0, Math.max(at, 0)).trim();
  return WORD.test(label) ? label : true;
}

export const opensList = async (element: ElementHandle, role: string): Promise<boolean> =>
  role === "button" && surelyOpens(await marksOf(element));

/**
 * The words the read shows beside `ref`, a button that opens a list, up to the field or the list
 * before it, and those over its group that name an ID, as a field has both (elements.ts), and the
 * words it is asked by, without the answer it shows. Which other buttons of the read open one is
 * asked only here, as few acts need it.
 */
export async function wordsAtButton(
  tab: Page,
  seen: ReadonlyMap<string, Seen>,
  ref: string,
): Promise<Pick<Seen, "beside" | "under"> & { readonly asks?: string }> {
  const lists = new Map<string, boolean | string>([[ref, false]]);
  const buttons = [...seen].flatMap(([each, { role }]) => (role === "button" ? [each] : []));
  for (let start = 0; start < buttons.length; start += BATCH) {
    const batch = buttons.slice(start, start + BATCH);
    const found = await Promise.all(batch.map((one) => withElement(tab, one, marksOf)));
    for (const [index, lookup] of found.entries()) {
      const one = batch[index];
      // The words before a button that is gone are read past it, so none goes unread.
      if (one !== undefined && !lookup.gone && surelyOpens(lookup.value))
        lists.set(one, askedBy(seen.get(one)?.name ?? "", lookup.value));
    }
  }
  const { beside, under, name } = withLists(seen, lists).get(ref) ?? {};
  return {
    ...(beside === undefined ? {} : { beside }),
    ...(under === undefined ? {} : { under }),
    ...(name === undefined ? {} : { asks: name }),
  };
}
