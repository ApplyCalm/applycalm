// The text in a box the page builds itself for a person to write in, which has no value. Playwright's
// read leaves it out where it stands right in a text box (Playwright 1.66), so the read that hides
// it (values-page.ts) and the marks that follow such a box (marks.ts) ask the page here. What is in
// doubt counts as the person's. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { asName } from "./opens-list.ts";
import { DIGIT, isPrompt } from "./unpicked.ts";

/**
 * What a frame shows of a node in such a box. A form gives its field named as one of these in place
 * of its own, so `lookIn` tells by the kind of each that it is one.
 */
export interface BoxNode {
  readonly nodeName: unknown;
  readonly nodeType?: unknown;
  readonly data?: unknown;
  readonly childNodes?: Iterable<BoxNode>;
  readonly shadowRoot?: {
    readonly nodeType?: unknown;
    readonly childNodes: Iterable<BoxNode>;
  } | null;
  /** What a page puts in a slot. */
  readonly assignedNodes?: unknown;
  /** The slot it shows in. */
  readonly assignedSlot?: unknown;
  readonly isContentEditable?: unknown;
  /** The control a label names. */
  readonly control?: unknown;
  readonly getAttribute?: (name: string) => string | null;
  readonly matches?: (which: string) => boolean;
  readonly checkVisibility?: (how: object) => boolean;
  readonly ownerDocument?: {
    readonly defaultView: {
      getComputedStyle(of: BoxNode): { readonly display: string; readonly visibility: string };
    } | null;
  } | null;
}

const readLook = Schema.decodeUnknownSync(
  Schema.Struct({
    isNative: Schema.Boolean,
    isOpen: Schema.Boolean,
    isTicked: Schema.Boolean,
    texts: Schema.Array(Schema.Struct({ text: Schema.String, isCaption: Schema.Boolean })),
  }),
);
type Look = ReturnType<typeof readLook>;

/**
 * Whether `node` is an input, a text area or a list of the browser's own, whether its page lets a
 * person write in any part of it, or did before it locked it, whether a tick box in it is chosen, and
 * each text on show in it that stands in no control of its own. It runs in the page, so it calls
 * nothing outside.
 */
export function lookIn(node: BoxNode): Look {
  const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag))
    return { isNative: true, isOpen: false, isTicked: false, texts: [] };
  const apart =
    'button, input, textarea, select, option, script, style, [role~="button" i], [role~="option" i]';
  const writes = (one: BoxNode) =>
    one.isContentEditable === true ||
    one.matches?.("[contenteditable], [contenteditable] *") === true;
  const partsIn = (one: BoxNode): Iterable<BoxNode> => {
    const own = [...(one.childNodes ?? [])];
    // The box's own text counts in whatever part of its shadow root it shows, also in a button.
    const slotted = one === node ? own.filter(({ assignedSlot }) => Boolean(assignedSlot)) : [];
    if (one.shadowRoot?.nodeType === 11) return [...one.shadowRoot.childNodes, ...slotted];
    const given: Iterable<BoxNode> =
      typeof one.assignedNodes === "function" ? one.assignedNodes() : [];
    return [...given].length > 0 ? given : own;
  };
  // Whether the text right in `one` shows, or nothing where no part of it can. A part with no box of
  // its own, as a slot, shows what it holds, and a part of a hidden one may show again.
  const showsIn = (one: BoxNode): boolean | undefined => {
    if (one.checkVisibility?.({ visibilityProperty: true }) !== false) return true;
    const style = one.ownerDocument?.defaultView?.getComputedStyle(one);
    const isBare = style?.display === "contents";
    if (!isBare && !one.checkVisibility({})) return undefined;
    return isBare && style.visibility === "visible";
  };
  const tickOf = ({ nodeName, control }: BoxNode) =>
    typeof nodeName === "string" &&
    nodeName.toUpperCase() === "LABEL" &&
    typeof control === "object" &&
    control !== null &&
    "type" in control &&
    (control.type === "checkbox" || control.type === "radio")
      ? { isChosen: "checked" in control && control.checked === true }
      : undefined;
  const texts: { text: string; isCaption: boolean }[] = [];
  let isTicked = false;
  let isOpen = writes(node) || typeof node.getAttribute?.("contenteditable") === "string";
  const left = [{ at: node, isCaption: false, isSeen: true }];
  for (let part = left.pop(); part !== undefined; part = left.pop())
    for (const child of partsIn(part.at)) {
      if (child.nodeType === 3 && typeof child.data === "string" && part.isSeen)
        texts.push({ text: child.data, isCaption: part.isCaption });
      const isElement = child.nodeType === 1 || typeof child.nodeType === "object";
      if (!isElement || child.matches?.(apart) === true) continue;
      const isSeen = showsIn(child);
      if (isSeen === undefined) continue;
      const tick = tickOf(child);
      isTicked ||= tick?.isChosen === true;
      isOpen ||= writes(child);
      left.push({ at: child, isCaption: part.isCaption || tick !== undefined, isSeen });
    }
  return { isNative: false, isOpen, isTicked, texts };
}

/** `lookIn` of `element`. */
export const lookOn = async (element: ElementHandle): Promise<Look> =>
  readLook(await element.evaluate(lookIn));

const TEXT_ROLES = new Set(["searchbox", "spinbutton", "textbox"]);
/** Whether an element in `role` may be such a box. */
export const mayBeBox = (role: string): boolean => TEXT_ROLES.has(role) || role === "combobox";

// Whether what was looked at is such a box: one in a role that takes text, or a list a person can
// write in, or could. `roles` are those it has and had, as its page may change them.
const isBox = (look: Look, roles: readonly string[], wasOpen: boolean): boolean =>
  !look.isNative &&
  roles.some((role) => TEXT_ROLES.has(role) || (role === "combobox" && (look.isOpen || wasOpen)));

/**
 * The texts in such a box, as Playwright writes a name, or none where it holds none or is no such
 * box. Words that only say to choose and the caption of a tick box are the page's, but in a box a
 * person can write in, or could once (`wasOpen`), as its page may have locked what they wrote.
 */
export function textsInBox(
  look: Look,
  roles: readonly string[],
  wasOpen = false,
): readonly string[] {
  if (!isBox(look, roles, wasOpen)) return [];
  const isTheirs = look.isOpen || wasOpen;
  return look.texts.flatMap(({ text, isCaption }) => {
    const name = asName(text);
    const isPages = isCaption || (isPrompt(name) && !DIGIT.test(name));
    return name === "" || (isPages && !isTheirs) ? [] : [name];
  });
}

/** Whether such a box holds text, or a tick box that is chosen. */
export const holdsIn = (look: Look, roles: readonly string[], wasOpen = false): boolean =>
  textsInBox(look, roles, wasOpen).length > 0 || (look.isTicked && isBox(look, roles, wasOpen));

const wordsOf = (text: string): readonly string[] =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** The letters and digits of `text`, run together. */
export const runOf = (text: string): string => wordsOf(text).join("");

/** Whether a part of `texts` stands in `name`: one of them, a word of one, or digits of one. */
export function standsIn(name: string, texts: readonly string[]): boolean {
  const words = new Set(texts.flatMap(wordsOf));
  const [own, runs] = [runOf(name), texts.map(runOf)];
  return (
    runs.some((run) => run.length > 1 && own.includes(run)) ||
    wordsOf(name).some(
      (word) => words.has(word) || (/\p{N}/u.test(word) && runs.some((run) => run.includes(word))),
    )
  );
}
