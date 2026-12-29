// The text in a field that saves itself, between the value that is saved and the next one.
export interface Draft {
  /** The value the field last showed or stands over. */
  readonly seen: string;
  /** What the person typed, until it is saved or a value from elsewhere takes its place. */
  readonly text?: string;
  /** What is wrong with the text, seen before it went to be saved. */
  readonly fault?: string;
  /** What the save said was wrong with the text. */
  readonly refusal?: string;
  /** Whether the text changed since the last try to save it. */
  readonly fresh: boolean;
  /** The texts on their way to be saved, the first sent first. */
  readonly sending: readonly string[];
  /** Whether a text typed before this one was just saved, whose value comes in with the next look. */
  readonly behind?: true;
}

export const startOf = (value: string): Draft => ({ seen: value, fresh: false, sending: [] });

export const given = ({ seen, sending }: Draft, text: string): Draft => ({
  seen,
  text,
  fresh: true,
  sending,
});

/** The text goes to be saved, or stays with what is wrong with it. */
export const tried = (
  { fault: _fault, refusal: _refusal, ...draft }: Draft,
  fault: string | undefined,
): Draft => ({
  ...draft,
  ...(fault === undefined
    ? { sending: draft.text === undefined ? draft.sending : [...draft.sending, draft.text] }
    : { fault }),
  fresh: false,
});

const without = (sending: readonly string[], sent: string) => {
  const first = sending.indexOf(sent);
  return sending.filter((_, index) => index !== first);
};

/** `sent` was not saved. It stays, with what the save said of it, as does any text typed since. */
export const refused = (draft: Draft, sent: string, refusal?: string): Draft => ({
  ...draft,
  ...(refusal !== undefined && draft.text === sent ? { refusal } : {}),
  sending: without(draft.sending, sent),
});

/** `sent` is saved. Text typed since then stays. */
export function settled(draft: Draft, sent: string): Draft {
  const sending = without(draft.sending, sent);
  return draft.text === sent && sending.length === 0
    ? startOf(draft.seen)
    : { ...draft, sending, behind: true };
}

/**
 * Another value came in, saved from here or from elsewhere. It takes the place of the text, unless
 * the person is typing on or it is of a save older than the text.
 */
export function follow(draft: Draft, value: string): Draft {
  const { behind, ...rest } = draft;
  if (value === draft.seen) return behind === true ? rest : draft;
  const { text, fresh, sending } = rest;
  const older = behind === true || sending.some((sent) => sent !== text);
  return fresh || older ? { ...rest, seen: value } : { ...startOf(value), sending };
}
