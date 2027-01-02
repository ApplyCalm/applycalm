// The text in a box the page builds itself for a person to write in, which has no value. Playwright's
// read leaves it out where it stands right in a text box (Playwright 1.66), so the read that hides
// it (values-page.ts) and the marks that follow such a box (marks.ts) ask the page here. What is in
// doubt counts as the person's. A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import { asName } from "./opens-list.ts";
import { isPrompt } from "./unpicked.ts";

/** What a frame shows of a node in such a box. */
export interface BoxNode {
  readonly nodeName: unknown;
  readonly nodeType?: unknown;
  readonly data?: unknown;
  readonly childNodes?: Iterable<BoxNode>;
  readonly isContentEditable?: unknown;
  /** The control a label names. */
  readonly control?: unknown;
  readonly getAttribute?: (name: string) => string | null;
  readonly matches?: (which: string) => boolean;
  readonly checkVisibility?: (how: object) => boolean;
}

const readLook = Schema.decodeUnknownSync(
  Schema.Struct({
    isNative: Schema.Boolean,
    isEditable: Schema.Boolean,
    isTicked: Schema.Boolean,
    texts: Schema.Array(Schema.Struct({ text: Schema.String, isOpen: Schema.Boolean })),
  }),
);
type Look = ReturnType<typeof readLook>;

/**
 * Whether `node` is an input, a text area or a list of the browser's own, whether its page lets a
 * person write in it, or did before it locked it, and each text on show in it that stands in no
 * control of its own, open where a person can write. The caption of a tick box is the page's but for
 * what is open in it, so `isTicked` says that one of them is chosen. It runs in the page, so it
 * calls nothing outside.
 */
export function lookIn(node: BoxNode): Look {
  const tag = typeof node.nodeName === "string" ? node.nodeName.toUpperCase() : "";
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag))
    return { isNative: true, isEditable: false, isTicked: false, texts: [] };
  const apart =
    'button, input, textarea, select, option, script, style, [role~="button" i], [role~="option" i]';
  const said = node.getAttribute?.("contenteditable") ?? null;
  const isEditable = node.isContentEditable === true || said !== null;
  const writes = (one: BoxNode) =>
    one.isContentEditable === true ||
    one.matches?.("[contenteditable], [contenteditable] *") === true;
  const tickOf = ({ control }: BoxNode) =>
    typeof control === "object" &&
    control !== null &&
    "type" in control &&
    (control.type === "checkbox" || control.type === "radio")
      ? { isChosen: "checked" in control && control.checked === true }
      : undefined;
  const texts: { text: string; isOpen: boolean }[] = [];
  let isTicked = false;
  const left = [{ at: node, isOpen: isEditable || writes(node), isCaption: false }];
  for (let part = left.pop(); part !== undefined; part = left.pop())
    for (const child of part.at.childNodes ?? []) {
      const { isOpen, isCaption } = part;
      if (child.nodeType === 3 && typeof child.data === "string" && (isOpen || !isCaption))
        texts.push({ text: child.data, isOpen });
      const isShown =
        child.nodeType === 1 &&
        child.matches?.(apart) !== true &&
        child.checkVisibility?.({ visibilityProperty: true }) !== false;
      if (!isShown) continue;
      const tick = tickOf(child);
      isTicked ||= tick?.isChosen === true;
      left.push({
        at: child,
        isOpen: isOpen || writes(child),
        isCaption: isCaption || tick !== undefined,
      });
    }
  return { isNative: false, isEditable, isTicked, texts };
}

/** `lookIn` of `element`. */
export const lookOn = async (element: ElementHandle): Promise<Look> =>
  readLook(await element.evaluate(lookIn));

const TEXT_ROLES = new Set(["searchbox", "spinbutton", "textbox"]);
/** Whether an element in `role` may be such a box. */
export const mayBeBox = (role: string): boolean => TEXT_ROLES.has(role) || role === "combobox";

// Whether what was looked at is such a box: one in a role that takes text, or a list a person may
// write in. `roles` are those it has and had, as its page may change them.
const isBox = ({ isNative, isEditable }: Look, roles: readonly string[]): boolean =>
  !isNative && roles.some((role) => TEXT_ROLES.has(role) || (role === "combobox" && isEditable));

/**
 * The texts in such a box, as Playwright writes a name, or none where it holds none or is no such
 * box. Words that only say to choose are the page's, but where a person can write.
 */
export const textsInBox = (look: Look, roles: readonly string[]): readonly string[] =>
  isBox(look, roles)
    ? look.texts.flatMap(({ text, isOpen }) => {
        const name = asName(text);
        return name === "" || (!isOpen && isPrompt(name)) ? [] : [name];
      })
    : [];

/** Whether such a box holds text, or a tick box that is chosen. */
export const holdsIn = (look: Look, roles: readonly string[]): boolean =>
  textsInBox(look, roles).length > 0 || (look.isTicked && isBox(look, roles));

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
