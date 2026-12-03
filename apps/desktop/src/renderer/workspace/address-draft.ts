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

/** The draft once `address`, as it was when the person sent it, has opened. */
export const opened = (draft: Draft, address: string): Draft => ({ ...draft, sent: address });

/**
 * The draft once the tab shows another address. The sent address gives way to it, and a draft the
 * person typed since, while it was sent or after, stays.
 */
export const tabMoved = (draft: Draft): Draft => {
  if (draft.sent === undefined) return draft;
  return { typed: draft.typed === draft.sent ? undefined : draft.typed, sent: undefined };
};
