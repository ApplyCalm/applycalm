import type { TFunction } from "i18next";
import type { Chord } from "../shared/chords.ts";

export * from "../shared/chords.ts";

/** A key held down, or one an input method takes, starts nothing, as in T3 Code. */
export function heldOrComposing(event: {
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly keyCode: number;
}): boolean {
  return event.repeat || event.isComposing || event.keyCode === 229;
}

/** The names of the keys that are words, from the message files. */
interface KeyWords {
  readonly ctrl: string;
  readonly shift: string;
}

/** A key, and those held with it. */
interface Held {
  readonly key: string;
  readonly mod: boolean;
  readonly shift: boolean;
}

/** Keys as T3 Code writes them: ⇧⌘M on a Mac, and Ctrl+Shift+M elsewhere. */
export function heldLabel({ key, mod, shift }: Held, mac: boolean, words: KeyWords): string {
  const label = mac
    ? `${shift ? "⇧" : ""}${mod ? "⌘" : ""}${key}`
    : [...(mod ? [words.ctrl] : []), ...(shift ? [words.shift] : []), key].join("+");
  // ⌘ and ⇧ take the direction of the words around them, so in Arabic they would come after the
  // letter. The isolate keeps the label left to right.
  return `⁦${label}⁩`;
}

/** A chord's keys, with its letter as the keyboard shows it. */
export const chordLabel = (chord: Chord, mac: boolean, words: KeyWords): string =>
  heldLabel({ key: chord.letter.toUpperCase(), mod: true, shift: chord.shift }, mac, words);

/** Whether the app runs on a Mac, where `mod` is Cmd. */
export const onMac = (): boolean => navigator.platform.startsWith("Mac");

export const onWindows = (): boolean => navigator.platform.startsWith("Win");

/** A chord's keys as this computer writes them, in the person's language. */
export const shortcutOf = (t: TFunction, chord: Chord): string =>
  chordLabel(chord, onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") });

/** A control's name with its shortcut, as its hover shows them. */
export const withShortcut = (t: TFunction, name: string, chord: Chord): string =>
  t("frame.withShortcut", { name, shortcut: shortcutOf(t, chord) });

// A menu or a dialog has the keys while it is open, wherever the focus is, so a page's shortcut
// waits until it closes. Settings, drawn as a window over the page, counts as one.
const POPUP = "[role=menu], [role=listbox], [role=dialog], [role=alertdialog]";
export const popupOpen = (): boolean => document.querySelector(POPUP) !== null;

// The app's own shortcuts still work over Settings: T3 Code's skip its `[data-app-modal]`.
const OVER_APP =
  "[role=menu], [role=listbox], [role=dialog]:not([data-page-window]), [role=alertdialog]";
export const popupOverApp = (): boolean => document.querySelector(OVER_APP) !== null;
