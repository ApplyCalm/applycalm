// The app's shortcuts pressed while a web page of the browser's has the keys. The page never sees
// them, as in T3 Code's preview (Manager.ts), and every other key stays with the page.
import type { Input } from "electron";
import {
  ADDRESS,
  AGENT_PICKER,
  asksNewApplication,
  EFFORT,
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

/** Whether `input` is the menu's key for Quit, which a page hears first and which does nothing there. */
export const quitsApp = (input: Keys, mac: boolean): boolean =>
  pressedChord(pressOf(input), mac, QUIT);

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
