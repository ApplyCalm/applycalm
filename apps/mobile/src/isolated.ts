import { isRightToLeft, type Language } from "./languages.ts";

/** `text` in marks that keep its direction to itself, so it neither takes nor changes the line's
 * (the desktop's renderer/format.ts). */
export const isolated = (text: string): string => `\u2068${text}\u2069`;

/** Names of any direction as one line, in the order the app's `language` is read. The mark before
 * them says so, as the iPhone takes no direction from isolated text. */
export const joined = (parts: readonly string[], language: Language): string =>
  parts.length === 0
    ? ""
    : (isRightToLeft(language) ? "\u200f" : "\u200e") + parts.map(isolated).join(" · ");
