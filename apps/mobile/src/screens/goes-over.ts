// A press on the card of a new need, or a tap on the lock screen. What the person typed on the page
// under it goes first, which can take a moment. They may close the card or go elsewhere until then.
interface Way<Shown> {
  /** Ends once the screen under the card sent what the person typed there. */
  readonly settles: () => Promise<unknown>;
  /** Whether the card still tells of `shown`. */
  readonly shows: (shown: Shown) => boolean;
  /** The screen the person is at. */
  readonly here: () => string | undefined;
  /** Keeps the card up until what this gives is called. */
  readonly hold: () => () => void;
  readonly opens: (shown: Shown) => void;
}

/** What a press on the card does. Of two presses the last one opens. */
export function goesOver<Shown>({ settles, shows, here, hold, opens }: Way<Shown>) {
  let last = 0;
  return async (shown: Shown): Promise<void> => {
    last += 1;
    const mine = last;
    const from = here();
    const release = hold();
    await settles();
    const goes = mine === last && here() === from && shows(shown);
    release();
    if (goes) opens(shown);
  };
}
