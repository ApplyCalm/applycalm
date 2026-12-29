// The rules of the message box's "/" menu, as T3 Code's composer has them (composerTrigger.ts,
// composerCommandKey.ts and composerMenuHighlight.ts). Its commands are /model, /clear and /side,
// as no agent can use /compact here (docs/T3_FEATURES.md §3).

/** The command being written: the words after its slash, and where it stands in the box. */
export interface Slash {
  readonly query: string;
  readonly start: number;
  readonly end: number;
}

/**
 * The command the person is writing in `text`, up to the caret. It is the box's first word. A
 * second slash anywhere in the word makes it a path, which is no command.
 */
export function slashAt(text: string, caret: number): Slash | undefined {
  const start = text.length - text.trimStart().length;
  const word = /^\/[^\s/\\]*(?![^\s/\\]*[/\\])/u.exec(text.slice(start))?.[0];
  if (word === undefined || caret <= start || caret > start + word.length) return undefined;
  return { query: text.slice(start + 1, caret), start, end: caret };
}

/**
 * The command the person is writing in `text` after other words, which counts only for a command of
 * any line, such as /model.
 */
export function slashInside(text: string, caret: number): Slash | undefined {
  const query = /(?<!\S)\/([^\s/\\]*)$/u.exec(text.slice(0, caret))?.[1];
  if (query === undefined || /^[^\s/\\]*[/\\]/u.test(text.slice(caret))) return undefined;
  const start = caret - query.length - 1;
  return text.slice(0, start).trim() === "" ? undefined : { query, start, end: caret };
}

/** An amount on the line, with at most two words after it, as in "6,000 US dollars". */
const AMOUNT = /\p{Nd}\S*(?:[^\S\n]+\S+){0,2}[^\S\n]+$/u;

/** Whether `slash` may still become the unit of an amount, as in "6,000 SAR /month". */
export const maybeMonth = (text: string, { query, start }: Slash): boolean =>
  "month".startsWith(plain(query)) && AMOUNT.test(text.slice(0, start));

/**
 * `text` once a command was picked for `slash`. As in T3 Code, only what stands between the slash
 * and the caret goes, since the words after the caret are the person's draft.
 */
export const withoutSlash = (text: string, { start, end }: Slash): string =>
  `${text.slice(0, start)}${text.slice(end)}`.trimStart();

/** Whether `text` is the command `name` and nothing else, which is never a message to the agent. */
export const isCommand = (text: string, name: string): boolean =>
  text.trim().toLowerCase() === `/${name}`;

/**
 * What the whole message `text` asks the side chat, by T3 Code's rule (parseSideChatCommand): the
 * words after /side or /btw, which may be none. A /btw repeated on its line counts once.
 */
export const sideQuestion = (text: string): string | undefined =>
  /^\/(?:side|btw(?:[^\S\n]+\/btw)*)(?=\s|$)([\s\S]*)$/iu.exec(text.trim())?.[1]?.trim();

const plain = (text: string): string => text.normalize("NFC").toLowerCase();

/**
 * The commands whose name begins with `query`. T3 Code also looks in what a command does, but Enter
 * picks at once, so a guess such as "/cv" must not find /clear.
 */
export function offered<C extends { readonly name: string }>(
  commands: readonly C[],
  query: string,
): C[] {
  return commands.filter(({ name }) => plain(name).startsWith(plain(query)));
}

/** The place of the highlight after an arrow, which goes round the list. */
export const highlighted = (from: number, way: "up" | "down", count: number): number =>
  (from + (way === "down" ? 1 : count - 1)) % count;

/** What the menu reads from a key press in the field. */
export interface MenuKeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly isComposing: boolean;
  readonly keyCode: number;
}

/**
 * What a key does to the open menu of `count` commands, or undefined where the box keeps the key,
 * as an input method's own keys. Chromium gives the key that ends its word the code 229. A menu
 * that `holds` Enter sends no message while it is open, whatever it found.
 */
export function menuKey(
  press: MenuKeyPress,
  count: number,
  holds = false,
): "up" | "down" | "pick" | "close" | "hold" | undefined {
  const { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode } = press;
  if (isComposing || keyCode === 229) return undefined;
  const mod = metaKey || ctrlKey;
  if (holds && key === "Enter" && (mod || (count === 0 && !shiftKey && !altKey))) return "hold";
  if (shiftKey || altKey || mod) return undefined;
  if (key === "Escape") return "close";
  if (count === 0) return undefined;
  if (key === "ArrowUp") return "up";
  if (key === "ArrowDown") return "down";
  return key === "Enter" || key === "Tab" ? "pick" : undefined;
}
