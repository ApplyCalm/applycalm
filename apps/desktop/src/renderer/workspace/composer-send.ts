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
