// The app's shortcuts as both sides read them: its own page, and the main process for a key
// pressed in the browser's page, which the app's page never hears.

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

/** T3 Code's `mod+f`, find in thread and find on page. */
export const FIND: Chord = { letter: "f", shift: false };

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
