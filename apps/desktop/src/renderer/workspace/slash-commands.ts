// The rules of the message box's "/" menu, as T3 Code's composer has them (composerTrigger.ts,
// composerCommandKey.ts and composerMenuHighlight.ts). Its one command is /clear, as no agent can
// use /compact here (docs/T3_FEATURES.md §3).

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

/** `text` once the command `name` was picked for `slash`: without that word, and with the rest. */
export function withoutSlash(text: string, slash: Slash, name: string): string {
  const whole = `/${name}`;
  const written = text.slice(slash.start, slash.start + whole.length).toLowerCase();
  const end = written === whole ? slash.start + whole.length : slash.end;
  return `${text.slice(0, slash.start)}${text.slice(end)}`.trimStart();
}

/** Whether `text` is the command `name` and nothing else, which is never a message to the agent. */
export const isCommand = (text: string, name: string): boolean =>
  text.trim().toLowerCase() === `/${name}`;

const plain = (text: string): string => text.normalize("NFC").toLowerCase();

/** The commands `query` finds, by their name or by the words that say what they do. */
export function offered<C extends { readonly name: string; readonly about: string }>(
  commands: readonly C[],
  query: string,
): C[] {
  const typed = plain(query);
  return commands.filter(
    ({ name, about }) => plain(name).includes(typed) || plain(about).includes(typed),
  );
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
 * as an input method's own keys. Chromium gives the key that ends its word the code 229.
 */
export function menuKey(
  press: MenuKeyPress,
  count: number,
): "up" | "down" | "pick" | "close" | undefined {
  const { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode } = press;
  if (isComposing || keyCode === 229 || shiftKey || altKey || metaKey || ctrlKey) return undefined;
  if (key === "Escape") return "close";
  if (count === 0) return undefined;
  if (key === "ArrowUp") return "up";
  if (key === "ArrowDown") return "down";
  return key === "Enter" || key === "Tab" ? "pick" : undefined;
}
