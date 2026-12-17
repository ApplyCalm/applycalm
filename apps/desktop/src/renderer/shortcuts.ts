import type { TFunction } from "i18next";

/** What a shortcut reads of a key press. */
export interface KeyPress {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** One of T3 Code's shortcuts: `mod`, Shift when it says so, and one letter. */
export interface Chord {
  /** The letter, in lower case. */
  readonly letter: string;
  readonly shift: boolean;
}

export const PALETTE: Chord = { letter: "k", shift: false };
/** T3 Code's `mod+f`, find in thread. */
export const FIND: Chord = { letter: "f", shift: false };
/** T3 Code's `mod+n`, a new thread, here a new application. The sidebar's button shows it. */
export const NEW_APPLICATION: Chord = { letter: "n", shift: false };
/** T3 Code's `mod+shift+o`, a new thread too. */
const NEW_APPLICATION_TOO: Chord = { letter: "o", shift: true };
/** T3 Code's `mod+shift+m`, which opens or closes the model picker, here the agent picker. */
export const AGENT_PICKER: Chord = { letter: "m", shift: true };
/** T3 Code's `mod+shift+e`, which opens the picker at its reasoning levels. */
export const EFFORT: Chord = { letter: "e", shift: true };
/** T3 Code's `mod+b`, which shows or hides the sidebar. */
export const SIDEBAR_TOGGLE: Chord = { letter: "b", shift: false };

/** Whether a key press is the chord, with Cmd as `mod` on a Mac and Ctrl elsewhere. */
export function pressedChord(press: KeyPress, mac: boolean, chord: Chord): boolean {
  const mod = mac ? press.metaKey && !press.ctrlKey : press.ctrlKey && !press.metaKey;
  if (!mod || press.altKey || press.shiftKey !== chord.shift) return false;
  // T3 Code's resolveEventKeys: a Latin letter is the key it types, wherever it lies. A letter of
  // another script counts by its key's place, so the shortcut is the same on an Arabic layout.
  const key = press.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key === chord.letter;
  return (
    (press.key.length === 1 || press.key === "Dead") &&
    press.code === `Key${chord.letter.toUpperCase()}`
  );
}

/** Whether a key press asks for a new application. */
export const asksNewApplication = (press: KeyPress, mac: boolean): boolean =>
  pressedChord(press, mac, NEW_APPLICATION) || pressedChord(press, mac, NEW_APPLICATION_TOO);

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

/** A chord as T3 Code writes it: ⇧⌘M on a Mac, and Ctrl+Shift+M elsewhere. */
export function chordLabel(chord: Chord, mac: boolean, words: KeyWords): string {
  const letter = chord.letter.toUpperCase();
  const label = mac
    ? `${chord.shift ? "⇧" : ""}⌘${letter}`
    : [words.ctrl, ...(chord.shift ? [words.shift] : []), letter].join("+");
  // ⌘ and ⇧ take the direction of the words around them, so in Arabic they would come after the
  // letter. The isolate keeps the label left to right.
  return `⁦${label}⁩`;
}

/** Whether the app runs on a Mac, where `mod` is Cmd. */
export const onMac = (): boolean => navigator.platform.startsWith("Mac");

/** A control's name with its shortcut, as its hover shows them. */
export const withShortcut = (t: TFunction, name: string, chord: Chord): string =>
  t("frame.withShortcut", {
    name,
    shortcut: chordLabel(chord, onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") }),
  });

// A menu or a dialog has the keys while it is open, wherever the focus is, so a page's shortcut
// waits until it closes. Settings, drawn as a window over the page, counts as one.
const POPUP = "[role=menu], [role=listbox], [role=dialog], [role=alertdialog]";
export const popupOpen = (): boolean => document.querySelector(POPUP) !== null;

// The app's own shortcuts still work over Settings: T3 Code's skip its `[data-app-modal]`.
const OVER_APP =
  "[role=menu], [role=listbox], [role=dialog]:not([data-page-window]), [role=alertdialog]";
export const popupOverApp = (): boolean => document.querySelector(OVER_APP) !== null;
