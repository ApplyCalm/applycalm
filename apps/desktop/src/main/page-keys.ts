// The app's shortcuts pressed while a web page of the browser's has the keys. The page never sees
// them, as in T3 Code's preview (Manager.ts), and every other key stays with the page.
import type { Input } from "electron";
import {
  ADDRESS,
  AGENT_PICKER,
  asksNewApplication,
  EFFORT,
  type KeyPress,
  NEXT_APPLICATION,
  numberPressed,
  PALETTE,
  partStep,
  pressedChord,
  PREVIOUS_APPLICATION,
  SETTINGS,
  SIDEBAR_TOGGLE,
} from "../shared/chords.ts";

// Cmd+F and Ctrl+F are find on page's (page-find.ts).
const CHORDS = [
  PALETTE,
  SIDEBAR_TOGGLE,
  SETTINGS,
  PREVIOUS_APPLICATION,
  NEXT_APPLICATION,
  ADDRESS,
  AGENT_PICKER,
  EFFORT,
];

/** The press the app takes from the page, or undefined for a key that is the page's. */
export function takenByApp(
  input: Pick<
    Input,
    "type" | "key" | "code" | "meta" | "control" | "alt" | "shift" | "isComposing"
  >,
  mac: boolean,
): KeyPress | undefined {
  if (input.type !== "keyDown" || input.isComposing) return undefined;
  const press = {
    key: input.key,
    code: input.code,
    metaKey: input.meta,
    ctrlKey: input.control,
    altKey: input.alt,
    shiftKey: input.shift,
  };
  const taken =
    CHORDS.some((chord) => pressedChord(press, mac, chord)) ||
    asksNewApplication(press, mac) ||
    numberPressed(press, mac) !== undefined ||
    partStep(press) !== undefined;
  return taken ? press : undefined;
}

/** Whether the press leaves the page for the app. The sidebar's shows it and leaves the keys. */
export const leavesPage = (press: KeyPress, mac: boolean): boolean =>
  !pressedChord(press, mac, SIDEBAR_TOGGLE);
