// The app's fixed shortcuts (DESIGN.md, Shortcuts), each T3 Code's own for the same action
// (keybindings.ts). The page reads them, and the main process reads those pressed in a web page.

/** What a shortcut reads of a key press. */
export interface KeyPress {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** One of T3 Code's shortcuts: `mod`, Shift when it says so, and one key. */
export interface Chord {
  /** The letter in lower case, or the sign the key types. */
  readonly letter: string;
  readonly shift: boolean;
  /** Where a key that types a sign lies. A letter's place is its own. */
  readonly place?: string;
}

export const PALETTE: Chord = { letter: "k", shift: false };
/** T3 Code's `mod+f`, find in thread and find on page. */
export const FIND: Chord = { letter: "f", shift: false };
/** T3 Code's `mod+n`, a new thread, here a new application. The sidebar's button shows it. */
export const NEW_APPLICATION: Chord = { letter: "n", shift: false };
/** T3 Code's `mod+shift+o`, a new thread too. */
export const NEW_APPLICATION_TOO: Chord = { letter: "o", shift: true };
/** T3 Code's `mod+shift+m`, which opens or closes the model picker, here the agent picker. */
export const AGENT_PICKER: Chord = { letter: "m", shift: true };
/** T3 Code's `mod+shift+e`, which opens the picker at its reasoning levels. */
export const EFFORT: Chord = { letter: "e", shift: true };
/** T3 Code's `mod+b`, which shows or hides the sidebar. */
export const SIDEBAR_TOGGLE: Chord = { letter: "b", shift: false };
/** `mod+,`, where a Mac's apps and T3 Code's menu open their settings. */
export const SETTINGS: Chord = { letter: ",", shift: false, place: "Comma" };
/** T3 Code's `mod+u`, which opens the Usage page. */
export const USAGE: Chord = { letter: "u", shift: false };
/** T3 Code's `mod+shift+[` and `mod+shift+]`, the thread before and after, here the application. */
export const PREVIOUS_APPLICATION: Chord = { letter: "[", shift: true, place: "BracketLeft" };
export const NEXT_APPLICATION: Chord = { letter: "]", shift: true, place: "BracketRight" };
/** T3 Code's `mod+z`, which undoes the last change of a thread, here of an application. */
export const UNDO: Chord = { letter: "z", shift: false };
/** The menu's own key for Quit. */
export const QUIT: Chord = { letter: "q", shift: false };
/** T3 Code's `mod+l`, the browser's address. */
export const ADDRESS: Chord = { letter: "l", shift: false };
/** T3 Code's `mod+t`, which adds to its right panel, here a tab to the browser. */
export const NEW_TAB: Chord = { letter: "t", shift: false };
/** T3 Code's `mod+shift+v`, which pastes as plain text and keeps a long paste in the message. */
export const PASTE_INLINE: Chord = { letter: "v", shift: true };

/** T3 Code's `mod+s`, which puts the message in the box aside, or takes one back into an empty box. */
export const STASH: Chord = { letter: "s", shift: false };

/** Whether `mod` alone is held: Cmd on a Mac, and Ctrl elsewhere. */
export function modHeld(
  press: Pick<KeyPress, "metaKey" | "ctrlKey" | "altKey">,
  mac: boolean,
): boolean {
  const mod = mac ? press.metaKey && !press.ctrlKey : press.ctrlKey && !press.metaKey;
  return mod && !press.altKey;
}

// Signs with a shortcut of their own: Settings, and the zoom. They lie elsewhere on some
// keyboards, as the minus of a French one on the 6, so their key's place tells nothing.
const OWN_SIGNS = new Set([",", "-", "=", "+"]);

/** Whether a key press is the chord, with Cmd as `mod` on a Mac and Ctrl elsewhere. */
export function pressedChord(press: KeyPress, mac: boolean, chord: Chord): boolean {
  if (!modHeld(press, mac) || press.shiftKey !== chord.shift) return false;
  // T3 Code's resolveEventKeys: a Latin letter is the key it types, wherever it lies. A letter of
  // another script counts by its key's place, so the shortcut is the same on an Arabic layout.
  const key = press.key.toLowerCase();
  if (key === chord.letter) return true;
  if (/^[a-z]$/.test(key) || OWN_SIGNS.has(key)) return false;
  return (
    (press.key.length === 1 || press.key === "Dead") &&
    press.code === (chord.place ?? `Key${chord.letter.toUpperCase()}`)
  );
}

/** Whether a key press asks for a new application. */
export const asksNewApplication = (press: KeyPress, mac: boolean): boolean =>
  pressedChord(press, mac, NEW_APPLICATION) || pressedChord(press, mac, NEW_APPLICATION_TOO);

/** The number, 1 to 9, of T3 Code's `mod+1` to `mod+9`, by the digit or its key's place. */
export function numberPressed(press: KeyPress, mac: boolean): number | undefined {
  if (!modHeld(press, mac) || press.shiftKey || OWN_SIGNS.has(press.key)) return undefined;
  const digit = /^[1-9]$/.test(press.key) ? press.key : /^Digit([1-9])$/.exec(press.code)?.[1];
  return digit === undefined ? undefined : Number(digit);
}

/** T3 Code's F6, with or without `mod`, to the window's next part, and Shift+F6 to the one before. */
export function partStep(press: KeyPress, mac: boolean): 1 | -1 | undefined {
  const alone = !press.metaKey && !press.ctrlKey && !press.altKey;
  if (press.key !== "F6" || !(alone || modHeld(press, mac))) return undefined;
  return press.shiftKey ? -1 : 1;
}
