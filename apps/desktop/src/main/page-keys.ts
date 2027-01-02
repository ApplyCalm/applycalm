// The app's shortcuts pressed while a web page of the browser's has the keys. The page never sees
// them, as in T3 Code's preview (Manager.ts), and every other key stays with the page.
import type { Input } from "electron";
import {
  ADDRESS,
  AGENT_PICKER,
  asksNewApplication,
  type Chord,
  EFFORT,
  FIND,
  type KeyPress,
  NEW_TAB,
  NEXT_APPLICATION,
  numberPressed,
  PALETTE,
  partStep,
  pressedChord,
  PREVIOUS_APPLICATION,
  QUIT,
  SETTINGS,
  SIDEBAR_TOGGLE,
  USAGE,
} from "../shared/chords.ts";
import { WIDE } from "../shared/browser.ts";

// Cmd+F and Ctrl+F are find on page's (page-find.ts).
const CHORDS = [
  PALETTE,
  SIDEBAR_TOGGLE,
  SETTINGS,
  USAGE,
  PREVIOUS_APPLICATION,
  NEXT_APPLICATION,
  ADDRESS,
  NEW_TAB,
  AGENT_PICKER,
  EFFORT,
];

type Keys = Pick<
  Input,
  "type" | "key" | "code" | "meta" | "control" | "alt" | "shift" | "isComposing"
>;

export const pressOf = (input: Keys): KeyPress => ({
  key: input.key,
  code: input.code,
  metaKey: input.meta,
  ctrlKey: input.control,
  altKey: input.alt,
  shiftKey: input.shift,
});

/**
 * Whether `input` is the menu's key for Quit, which a page hears first and which does nothing there.
 * Electron gives Quit no key on Windows.
 */
export const quitsApp = (input: Keys, platform: NodeJS.Platform): boolean =>
  platform !== "win32" && pressedChord(pressOf(input), platform === "darwin", QUIT);

const SELECT_ALL: Chord = { letter: "a", shift: false };
// The menu's shortcuts that change nothing in the page (menu.ts): copy, select all and minimize.
const MENU_ONLY: readonly Chord[] = [
  { letter: "c", shift: false },
  SELECT_ALL,
  { letter: "m", shift: false },
];
/** Hide on a Mac, and with Option held Hide Others. */
const HIDE: Chord = { letter: "h", shift: false };
const ACTUAL_SIZE: Chord = { letter: "0", shift: false, place: "Digit0" };
const ZOOM_OUT: Chord = { letter: "-", shift: false };
const ZOOM_IN: Chord = { letter: "+", shift: true };

/**
 * Whether the menu takes `press` for its zoom. A Mac goes by the sign, typed anywhere. Windows and
 * Linux go by the key, and one of the number pad or a digit with that sign is another key there.
 */
function zooms(press: KeyPress, mac: boolean): boolean {
  const zoom = [ACTUAL_SIZE, ZOOM_OUT, ZOOM_IN].some((chord) => pressedChord(press, mac, chord));
  if (mac) return zoom || pressedChord(press, mac, { ...ZOOM_IN, shift: false });
  return zoom && (press.code === ACTUAL_SIZE.place || !/^(?:Numpad|Digit)/.test(press.code));
}

/**
 * Whether `input` is a shortcut of the menu that only asks the app for something. A page hears it
 * too, but undo, redo, cut and each paste can change a field there, so they are none of these.
 */
export function menuOnly(input: Keys, platform: NodeJS.Platform): boolean {
  const mac = platform === "darwin";
  const press = pressOf(input);
  if (zooms(press, mac) || MENU_ONLY.some((chord) => pressedChord(press, mac, chord))) return true;
  if (quitsApp(input, platform)) return true;
  const { ctrlKey, metaKey, altKey, shiftKey } = press;
  if (!mac) return press.key === "F11" && !ctrlKey && !metaKey && !altKey && !shiftKey;
  return (
    pressedChord({ ...press, altKey: false }, mac, HIDE) ||
    (ctrlKey && pressedChord({ ...press, ctrlKey: false }, mac, FIND))
  );
}

/**
 * Whether `input` is such a shortcut that also leaves the tab with the agent at work in it. Select
 * all does not, as the agent's next letter would take the place of all it typed in its box.
 */
export const leavesToAgent = (input: Keys, platform: NodeJS.Platform): boolean =>
  menuOnly(input, platform) && !pressedChord(pressOf(input), platform === "darwin", SELECT_ALL);

/** The press the app takes from the page, or undefined for a key that is the page's. */
export function takenByApp(input: Keys, mac: boolean): KeyPress | undefined {
  if (input.type !== "keyDown" || input.isComposing) return undefined;
  const press = pressOf(input);
  const taken =
    CHORDS.some((chord) => pressedChord(press, mac, chord)) ||
    asksNewApplication(press, mac) ||
    numberPressed(press, mac) !== undefined ||
    partStep(press, mac) !== undefined;
  return taken ? press : undefined;
}

/**
 * Whether the press leaves the page for the app, in a window `width` of the app's pixels wide. The
 * sidebar's shows it beside the page and leaves the keys. Over the panes it takes them, for Escape.
 */
export const leavesPage = (press: KeyPress, mac: boolean, width: number): boolean =>
  !pressedChord(press, mac, SIDEBAR_TOGGLE) || width < WIDE;
