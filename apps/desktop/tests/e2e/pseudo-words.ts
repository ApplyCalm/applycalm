// The pseudo-language of ARCHITECTURE §12.6: English with every message longer, put into the live
// page, so a screen that cuts a long translation shows it before anyone translates.
import type { Page } from "playwright-core";

/** Ends every long message, so a test can tell it from the app's English. */
export const MARK = "~";
const FILLER = "and a few more words to make it long";

/** A name stays as it is in every language, and so does the label of a key. */
const NAMES = [
  /^product$/,
  /^settings\.language\.(?:en|ar)$/,
  /^settings\.providers\.names\./,
  /^settings\.providers\.cli\.vendors\./,
  /^frame\.key/,
];

export interface Words {
  readonly [key: string]: string | Words;
}

/** A short message grows by its own length and a longer one by two fifths, as German's do. */
function longer(message: string): string {
  const grow = Math.max(3, Math.ceil(message.length * (message.length <= 20 ? 1 : 0.4)));
  return `${message} ${FILLER.repeat(Math.ceil(grow / FILLER.length))
    .slice(0, grow)
    .trim()}${MARK}`;
}

const isWords = (value: unknown): value is Words => typeof value === "object" && value !== null;

/** Every message of the English file made longer, with its `{{values}}` kept. */
export function longWords(source: unknown, prefix = ""): Words {
  if (!isWords(source)) throw new Error("The message file holds no messages");
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => {
      const path = `${prefix}${key}`;
      if (typeof value !== "string") return [key, longWords(value, `${path}.`)];
      return [key, NAMES.some((name) => name.test(path)) ? value : longer(value)];
    }),
  );
}

/**
 * Runs in the page: gives the page's own i18next `words` as one more language, and waits until the
 * page has drawn them. React keeps the instance only in its tree, so this walks the tree to it.
 */
async function swapInPage(words: Words): Promise<void> {
  const root: unknown = document.querySelector("#root");
  const name = Object.keys(Object(root)).find((key) => key.startsWith("__reactContainer$"));
  // `Object` gives an empty one for a missing part, so a step off the tree reads undefined.
  const container: unknown = Reflect.get(Object(root), name ?? "");
  const top: unknown = Reflect.get(Object(container), "stateNode");
  const queue: unknown[] = [Reflect.get(Object(top), "current")];
  let instance: unknown;
  while (queue.length > 0 && instance === undefined) {
    const fiber: unknown = queue.pop();
    if (typeof fiber !== "object" || fiber === null) continue;
    const props: unknown = Reflect.get(fiber, "memoizedProps");
    const held: unknown = Reflect.get(Object(props), "i18n");
    if (typeof Reflect.get(Object(held), "addResourceBundle") === "function") instance = held;
    queue.push(Reflect.get(fiber, "sibling"), Reflect.get(fiber, "child"));
  }
  const add: unknown = Reflect.get(Object(instance), "addResourceBundle");
  const change: unknown = Reflect.get(Object(instance), "changeLanguage");
  if (typeof add !== "function" || typeof change !== "function")
    throw new Error("React's tree holds no i18next");
  Reflect.apply(add, instance, ["en-XA", "app", words, true, true]);
  await Reflect.apply(change, instance, ["en-XA"]);
  const until = performance.now() + 10_000;
  // Two frames: a part that measures its words draws once more after the first.
  for (let still = 0; still < 2;) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    still = document.querySelector("[aria-busy=true]") === null ? still + 1 : 0;
    if (performance.now() > until) throw new Error("The page still draws after 10 s");
  }
  await document.fonts.ready;
}

/** Puts the long messages into the page that shows. A load of the page takes them out again. */
export const swapWords = (page: Page, words: Words): Promise<void> =>
  page.evaluate(swapInPage, words);

/**
 * Runs in the page: each box of one height that holds words cut off below, such as a button whose
 * words wrap. A box that scrolls, and one that clamps its lines on purpose, are left out.
 */
export function cutBelow(): string[] {
  const found: string[] = [];
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!element.checkVisibility() || element.clientWidth <= 1) continue;
    if (element.scrollHeight <= element.clientHeight + 2) continue;
    const style = getComputedStyle(element);
    const pressed = element.matches("button, a, [role=button], [role=tab], [role=option]");
    const cuts = /hidden|clip/.test(style.overflowY);
    if ((!cuts && !pressed) || style.display === "inline") continue;
    if (style.webkitLineClamp !== "none" || style.maskImage !== "none") continue;
    const text = element.textContent?.trim() ?? "";
    if (text !== "") found.push(`${element.tagName.toLowerCase()} "${text.slice(0, 60)}"`);
  }
  return found;
}

/** Runs in the page: each block whose own words run out of its side, over what stands there. */
export function spillsOut(): string[] {
  const found: string[] = [];
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!element.checkVisibility() || element.clientWidth <= 1) continue;
    if (element.scrollWidth <= element.clientWidth + 2) continue;
    if (getComputedStyle(element).overflowX !== "visible") continue;
    const own = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    const text = own
      .map((node) => node.textContent ?? "")
      .join("")
      .trim();
    if (text !== "") found.push(`${element.tagName.toLowerCase()} "${text.slice(0, 60)}"`);
  }
  return found;
}
