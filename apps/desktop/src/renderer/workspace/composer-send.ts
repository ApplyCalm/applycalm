import type { Choices } from "../../shared/choices.ts";
import { modHeld } from "../../shared/chords.ts";
import type { StopPhase } from "./stop-phase.ts";

/** The id of the message box's field, which takes the focus back from a control that leaves. */
export const COMPOSER_FIELD = "composer";

/** What the message box is given to send with. */
export interface SendWith {
  /** Send is off, while no agent is there to read the message. */
  readonly off: boolean;
  /** Whether the box has somewhere to send to. A drawn screen has none. */
  readonly sends: boolean;
  readonly canSend?: ((text: string) => boolean) | undefined;
}

export interface SendState {
  /** `text` goes out on Enter and on the send or queue button. */
  readonly ready: boolean;
  /** The send button shows off. */
  readonly sendOff: boolean;
}

/** What the box may do with `text`. Enter and the button ask here, so they never disagree. */
export function sendStateOf({ off, sends, canSend }: SendWith, text: string): SendState {
  const sendable = sends && (canSend === undefined || canSend(text));
  return { ready: sendable && !off, sendOff: off || (sends && !sendable) };
}

/** Why the send button is off, for its hover text. */
export type OffReason =
  | "loading"
  | "unavailable"
  | "sending"
  | "askFiles"
  | "askFields"
  | "askMentions"
  | "reading"
  | "interrupted"
  | "locked"
  | "room"
  | "long"
  | "words"
  | "wrong";

export interface OffWith {
  readonly off: "loading" | "unavailable" | undefined;
  /** A message is on its way. */
  readonly busy: boolean;
  /** The box holds files and names a model, whose helper reads words alone. */
  readonly askFiles?: boolean;
  /** The box names fields of the page and a model, whose helper is told of no field. */
  readonly askFields?: boolean;
  /** The box mentions something and names a model, whose helper is told of no mention. */
  readonly askMentions?: boolean;
  /** A picture is still being read. */
  readonly reading: boolean;
  readonly interrupted?: boolean;
  /** A PDF waits for its password. */
  readonly locked?: boolean;
  /** The draft holds more files than an application takes. */
  readonly pastRoom?: boolean;
  readonly pictured: boolean;
  /** The message names fields of the page, or mentions something. */
  readonly pointed?: boolean;
  /** The most characters a message holds, when the box has a limit. */
  readonly max: number | undefined;
}

/** Why the box sends nothing now. An empty box gives no reason, as in T3 Code. */
export function offReasonOf(box: OffWith, text: string): OffReason | undefined {
  if (box.off) return box.off;
  if (box.busy) return "sending";
  if (box.askFiles) return "askFiles";
  if (box.askFields) return "askFields";
  if (box.askMentions) return "askMentions";
  if (box.reading) return "reading";
  if (box.interrupted) return "interrupted";
  if (box.locked) return "locked";
  if (box.pastRoom) return "room";
  const { length } = text.trim();
  if (box.max !== undefined && length > box.max) return "long";
  if (length > 0) return undefined;
  if (box.pointed) return "wrong";
  return box.pictured ? "words" : undefined;
}

/** Whether the box holds something to send: words, a picture or a field, in a box that sends. */
export function writtenIn(
  box: { sends: boolean; pictured: boolean; pointed?: boolean },
  text: string,
): boolean {
  return box.sends && (box.pictured || box.pointed === true || text.trim() !== "");
}

export interface ButtonsWith {
  readonly working: boolean;
  /** The box holds something to send, whether or not it can go now. */
  readonly written: boolean;
  readonly phase: StopPhase | undefined;
  /** What is written changes a queued message. */
  readonly editing?: boolean;
  /** The turn at work takes what is written now. */
  readonly steers?: boolean;
  /** The message names a model, so it asks a helper on it. */
  readonly asks?: boolean;
  /** The agent has not answered Stop, so Force stop has its place. */
  readonly ignoresStop?: boolean;
  /** The run was told to stop, by a press this box may not have seen. */
  readonly stopping?: boolean;
}

export interface Buttons {
  readonly submit: "send" | "steer" | "queue" | "update" | "ask" | undefined;
  /** Stop, and whether it takes a press. */
  readonly stop: "on" | "off" | undefined;
}

/**
 * The buttons at the end of the box's foot, by T3 Code's rule (ComposerPrimaryActions.tsx). Stop
 * stands alone while the agent works and nothing is written. What is written takes its place with
 * the button that sends it, and a pressed Stop stays after that until its run ends, as Force stop
 * does. What asks a helper goes past the agent at work, so Stop stays beside it.
 */
export function buttonsOf(box: ButtonsWith): Buttons {
  const { working, written, phase, editing, steers, asks } = box;
  const told = working && box.stopping === true && box.ignoresStop !== true && phase === undefined;
  const pending = told || phase === "pending";
  const stop = pending ? "off" : "on";
  if (working && !written) return { submit: undefined, stop };
  const stopped = pending || phase === "timedOut";
  const stays = stopped || (working && (asks === true || box.ignoresStop === true));
  const after = stays ? stop : undefined;
  if (asks) return { submit: "ask", stop: after };
  const goes = working ? (steers ? "steer" : "queue") : "send";
  return { submit: editing ? "update" : goes, stop: after };
}

/**
 * Whether a press on Stop is the later press of a double press that began on the button Stop took
 * the place of. The page counts the presses of one such run of them (`detail`), and a key gives 0.
 * Force stop comes where Stop was pressed, so of quick presses it takes the first alone.
 */
export function slipped(
  detail: number,
  began: "submit" | "stop" | undefined,
  forces = false,
): boolean {
  return detail > 1 && (forces || began === "submit");
}

/**
 * Whether a press on the button asks for the other of the two ways a message goes to an
 * agent at work, as T3 Code's `mod` does: Cmd on a Mac, and Ctrl elsewhere.
 */
export const asksOther = (
  press: { readonly metaKey: boolean; readonly ctrlKey: boolean },
  mac: boolean,
): boolean => (mac ? press.metaKey : press.ctrlKey);

/**
 * Whether a message goes into a turn at work that takes it, by T3 Code's rule: as the person chose
 * in Settings, and the other way where the press asks for it.
 */
export const intoTurn = (whileWorking: Choices["whileWorking"], other: boolean): boolean =>
  (whileWorking === "now") !== other;

/** Whether only `mod` with Enter sends `text`, as the person chose in Settings. */
export const needsMod = (sendKey: Choices["sendKey"], text: string): boolean =>
  sendKey === "modEnter" || (sendKey === "modEnterForLines" && text.includes("\n"));

/**
 * Whether Enter asks for the other of the two ways, by T3 Code's rule
 * (`resolveShortcutForComposerModifier`): with `mod`, and with Shift too where `mod` sends.
 */
export const enterAsksOther = (
  press: Pick<KeyPress, "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
  modSends: boolean,
  mac: boolean,
): boolean => modHeld(press, mac) && press.shiftKey === modSends;

/** What the field's key handler reads from a key press. */
export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly keyCode: number;
}

/**
 * What a key press in the field does, by T3 Code's rule (`composerSubmissionIntentForKey`). Enter
 * sends. With Shift or Alt, or while an input method has it, the field keeps the key. Chromium
 * gives the Enter that picks a candidate key code 229. A held Enter does nothing more. Where the
 * person chose that `mod` sends, always or for a `text` of several lines, only Cmd does on a Mac
 * and only Ctrl elsewhere, as Settings shows.
 */
export function enterDoes(
  press: KeyPress,
  sendKey: Choices["sendKey"],
  text: string,
  mac: boolean,
): "send" | "leave" | "nothing" {
  const { key, shiftKey, altKey, repeat, isComposing, keyCode } = press;
  if (key !== "Enter" || shiftKey || altKey || isComposing || keyCode === 229) return "leave";
  if (needsMod(sendKey, text) && !modHeld(press, mac)) return "leave";
  return repeat ? "nothing" : "send";
}

interface Field {
  readonly sendKey: Choices["sendKey"];
  readonly text: string;
  /** The agent works, so a press can ask for the other way. */
  readonly working: boolean;
  /** With no agent at work, the same press sends and goes to the next application. */
  readonly goesOn?: boolean;
}

/** What a key press in the message box does, and whether it asks for the other way. */
export function enterInField(press: KeyPress, field: Field, mac: boolean) {
  const { sendKey, text, working, goesOn = false } = field;
  const other = (working || goesOn) && enterAsksOther(press, needsMod(sendKey, text), mac);
  // The Shift that asks for the other way writes no line.
  const plain = other ? { ...press, shiftKey: false } : press;
  return { does: enterDoes(plain, sendKey, text, mac), other };
}
