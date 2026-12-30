// A press on the card of a new need. What the person typed on the page under it goes first, which
// can take a moment, and they may close the card or go elsewhere until then.
interface Way {
  /** Ends once the screen under the card sent what the person typed there. */
  readonly settles: () => Promise<unknown>;
  /** Whether the card still tells of `application`. */
  readonly shows: (application: string) => boolean;
  /** The screen the person is at. */
  readonly here: () => string | undefined;
  /** Keeps the card up until what this gives is called. */
  readonly hold: () => () => void;
  readonly opens: (application: string) => void;
}

/** What a press on the card does. Of two presses the last one opens. */
export function goesOver({ settles, shows, here, hold, opens }: Way) {
  let last = 0;
  return async (application: string): Promise<void> => {
    last += 1;
    const mine = last;
    const from = here();
    const release = hold();
    await settles();
    const goes = mine === last && here() === from && shows(application);
    release();
    if (goes) opens(application);
  };
}
