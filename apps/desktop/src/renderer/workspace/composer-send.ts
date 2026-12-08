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

/** What the field's key handler reads from a key press. */
export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
  readonly isComposing: boolean;
  readonly keyCode: number;
}

/**
 * What a key press in the field does, by T3 Code's rule (`composerSubmissionIntentForKey`). Enter
 * sends. With Shift or Alt, or while an input method has it, the field keeps the key. Chromium
 * gives the Enter that picks a candidate key code 229. A held Enter does nothing more.
 */
export function enterDoes(press: KeyPress): "send" | "leave" | "nothing" {
  const { key, shiftKey, altKey, repeat, isComposing, keyCode } = press;
  if (key !== "Enter" || shiftKey || altKey || isComposing || keyCode === 229) return "leave";
  return repeat ? "nothing" : "send";
}
