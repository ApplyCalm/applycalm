// The address field's draft. What the person types stays while the tab's address changes under
// it, as a file a load answers with changes it, and once an address they sent opens, the tab's
// next address shows in its place.

/** What the person typed in the address field, and the address they sent that the tab opened. */
export interface Draft {
  readonly typed: string | undefined;
  readonly sent: string | undefined;
}

export const NO_DRAFT: Draft = { typed: undefined, sent: undefined };

export const typed = (draft: Draft, text: string): Draft => ({ ...draft, typed: text });

/**
 * The draft once the tab shows another address. The sent address gives way to it, and a draft the
 * person typed since, while it was sent or after, stays.
 */
export const tabMoved = (draft: Draft): Draft => {
  if (draft.sent === undefined) return draft;
  return { typed: draft.typed === draft.sent ? undefined : draft.typed, sent: undefined };
};

/**
 * The draft once `address`, as it was when the person sent it, has opened. When the tab already
 * moved while it was sent, as an address that redirects at once does, it gives way now.
 */
export const opened = (draft: Draft, address: string, movedMeanwhile: boolean): Draft => {
  const sent = { ...draft, sent: address };
  return movedMeanwhile ? tabMoved(sent) : sent;
};

/** What the address field holds while the person stays at one tab. */
export interface Field {
  /** Counts the tabs they came to, so what was sent from one is told apart at the next. */
  readonly stay: number;
  readonly draft: Draft;
  /** Whether the text sent last is no address. */
  readonly refused: boolean;
}

export const NEW_FIELD: Field = { stay: 0, draft: NO_DRAFT, refused: false };

/** The field once the person is at another tab, which starts with nothing of the one before. */
export const atAnotherTab = ({ stay }: Field): Field => ({ ...NEW_FIELD, stay: stay + 1 });

interface Answer {
  /** The stay it was sent in. */
  readonly stay: number;
  readonly address: string;
  /** Whether it is an address, which the tab then opens. */
  readonly opens: boolean;
  /** Whether the tab moved while it was sent. */
  readonly moved: boolean;
}

/** The field once the app answered what was sent. An answer for another tab changes nothing here. */
export function answered(field: Field, { stay, address, opens, moved }: Answer): Field {
  if (field.stay !== stay) return field;
  const draft = opens ? opened(field.draft, address, moved) : field.draft;
  return { ...field, draft, refused: !opens };
}
