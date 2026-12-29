// The address field's draft. What the person types stays while the tab's address changes under
// it, as a file a load answers with changes it, and once an address they sent opens, the tab's
// next address shows in its place.
import type { TabState } from "../../shared/browser.ts";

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
  /** Counts the stays, so what was sent in one is told apart in the next (`whileAt`). */
  readonly stay: number;
  readonly draft: Draft;
  /** Whether the text sent last is no address. */
  readonly refused: boolean;
}

export const NEW_FIELD: Field = { stay: 0, draft: NO_DRAFT, refused: false };

/** The field once the person is at another tab, which starts with nothing of the one before. */
export const atAnotherTab = ({ stay }: Field): Field => ({ ...NEW_FIELD, stay: stay + 1 });

/**
 * Whether the tabs show another one than `last`, none too, as a change of the browser profile takes
 * them all away. The first tab to come is no other, as it can come while the person types its address.
 * The plus can bring the second with it.
 */
export function isAnotherTab(
  last: number | undefined,
  tabs: Pick<TabState, "tabs" | "shown"> | undefined,
): boolean {
  const came = last === undefined && tabs?.shown === 0;
  return tabs?.tabs[tabs.shown]?.id !== last && !came;
}

interface Answer {
  readonly address: string;
  /** Whether it is an address, which the tab then opens. */
  readonly opens: boolean;
  /** Whether the tab moved while it was sent. */
  readonly moved: boolean;
}

/** The field once the app answered what was sent, which tells nothing of what is typed since. */
export function answered(field: Field, { address, opens, moved }: Answer): Field {
  const draft = opens ? opened(field.draft, address, moved) : field.draft;
  const { typed: now = address } = field.draft;
  return { ...field, draft, refused: now === address ? !opens : field.refused };
}

interface Hears<A> {
  /** The app answered, whichever tab is on show by then. */
  readonly came: () => void;
  readonly answered: (answer: A) => void;
  readonly failed: () => void;
}

/**
 * Tells what came of `sent` while the person still is at the tab they sent it from, by the `stay` of
 * now. Later it is of no tab on show, so only that an answer `came` is told, and a failure goes to
 * the developer console.
 */
export async function whileAt<A>(stay: () => number, sent: Promise<A>, hears: Hears<A>) {
  const from = stay();
  try {
    const answer = await sent;
    hears.came();
    if (stay() === from) hears.answered(answer);
  } catch (error) {
    if (stay() === from) hears.failed();
    else console.error(error);
  }
}
