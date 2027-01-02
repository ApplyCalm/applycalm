// The text in a box the page builds itself for a person to write in, which has no value. Playwright's
// read leaves it out where it stands right in a text box (Playwright 1.66), so the read that hides
// it (values-page.ts) and the marks that follow such a box (marks.ts) ask the page here. What is in
// doubt counts as the person's. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { asName } from "./opens-list.ts";
import { DIGIT, isPrompt } from "./unpicked.ts";

/** What a frame shows of a node in such a box. */
export interface BoxNode {
  readonly nodeName: unknown;
  readonly nodeType?: unknown;
  readonly data?: unknown;
  readonly childNodes?: Iterable<BoxNode>;
  readonly shadowRoot?: { readonly childNodes: Iterable<BoxNode> } | null;
  /** What a page puts in a slot. In a form it may be a field of that name. */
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
    isEditable: Schema.Boolean,
    isTicked: Schema.Boolean,
    openParts: Schema.Finite,
    texts: Schema.Array(
      Schema.Struct({ text: Schema.String, isOpen: Schema.Boolean, isCaption: Schema.Boolean }),
    ),
  }),
);
type Look = ReturnType<typeof readLook>;

/**
 * Whether `node` is an input, a text area or a list of the browser's own, whether its page lets a
 * person write in it, or did before it locked it, and each text on show in it that stands in no
 * control of its own, open where a person can write. `openParts` counts the places to write in, and
 * `isTicked` says that a tick box in it is chosen. It runs in the page, so it calls nothing outside.
 */
export function lookIn(node: BoxNode): Look {
  const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag))
    return { isNative: true, isEditable: false, isTicked: false, openParts: 0, texts: [] };
  const apart =
    'button, input, textarea, select, option, script, style, [role~="button" i], [role~="option" i]';
  const said = node.getAttribute?.("contenteditable") ?? null;
  const isEditable = node.isContentEditable === true || said !== null;
  const writes = (one: BoxNode) =>
    one.isContentEditable === true ||
    one.matches?.("[contenteditable], [contenteditable] *") === true;
  const partsIn = (one: BoxNode): Iterable<BoxNode> => {
    const own = [...(one.childNodes ?? [])];
    // The box's own text counts in whatever part of its shadow root it shows, also in a button.
    const slotted = one === node ? own.filter(({ assignedSlot }) => Boolean(assignedSlot)) : [];
    if (one.shadowRoot) return [...one.shadowRoot.childNodes, ...slotted];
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
  const tickOf = ({ control }: BoxNode) =>
    typeof control === "object" &&
    control !== null &&
    "type" in control &&
    (control.type === "checkbox" || control.type === "radio")
      ? { isChosen: "checked" in control && control.checked === true }
      : undefined;
  const texts: { text: string; isOpen: boolean; isCaption: boolean }[] = [];
  let isTicked = false;
  const left = [{ at: node, isOpen: isEditable || writes(node), isCaption: false, isSeen: true }];
  let openParts = left.filter(({ isOpen }) => isOpen).length;
  for (let part = left.pop(); part !== undefined; part = left.pop())
    for (const child of partsIn(part.at)) {
      const { isOpen, isCaption } = part;
      if (child.nodeType === 3 && typeof child.data === "string" && part.isSeen)
        texts.push({ text: child.data, isOpen, isCaption });
      if (child.nodeType !== 1 || child.matches?.(apart) === true) continue;
      const isSeen = showsIn(child);
      if (isSeen === undefined) continue;
      const tick = tickOf(child);
      isTicked ||= tick?.isChosen === true;
      if (!isOpen && writes(child)) openParts += 1;
      left.push({
        at: child,
        isOpen: isOpen || writes(child),
        isCaption: isCaption || tick !== undefined,
        isSeen,
      });
    }
  return { isNative: false, isEditable, isTicked, openParts, texts };
}

/** `lookIn` of `element`. */
export const lookOn = async (element: ElementHandle): Promise<Look> =>
  readLook(await element.evaluate(lookIn));

const TEXT_ROLES = new Set(["searchbox", "spinbutton", "textbox"]);
/** Whether an element in `role` may be such a box. */
export const mayBeBox = (role: string): boolean => TEXT_ROLES.has(role) || role === "combobox";

/** Whether its page locked a place to write in, of which the box had `before`. */
const isLocked = ({ openParts }: Look, before: number): boolean => openParts < before;

// Whether what was looked at is such a box: one in a role that takes text, or a list a person may
// write in, or could. `roles` are those it has and had, as its page may change them.
const isBox = (look: Look, roles: readonly string[], before: number): boolean =>
  !look.isNative &&
  roles.some(
    (role) =>
      TEXT_ROLES.has(role) || (role === "combobox" && (look.isEditable || isLocked(look, before))),
  );

/**
 * The texts in such a box, as Playwright writes a name, or none where it holds none or is no such
 * box. Words that only say to choose and the caption of a tick box are the page's, but where a
 * person can write, and anywhere once its page locked one of the places to write in it had `before`.
 */
export function textsInBox(look: Look, roles: readonly string[], before = 0): readonly string[] {
  if (!isBox(look, roles, before)) return [];
  const isTheirs = isLocked(look, before);
  return look.texts.flatMap(({ text, isOpen, isCaption }) => {
    const name = asName(text);
    const isPages = isCaption || (isPrompt(name) && !DIGIT.test(name));
    return name === "" || (isPages && !isOpen && !isTheirs) ? [] : [name];
  });
}

/** Whether such a box holds text, or a tick box that is chosen. */
export const holdsIn = (look: Look, roles: readonly string[], before = 0): boolean =>
  textsInBox(look, roles, before).length > 0 || (look.isTicked && isBox(look, roles, before));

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
