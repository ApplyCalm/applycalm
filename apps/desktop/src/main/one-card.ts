// The cards one turn shows for what its agent suggests: one at a time, a limited number, and an
// answer that holds until the person writes again (ARCHITECTURE §3.6).

/** `came`, or `still` while the card waits after `holdMs` or once the agent's call left. */
export async function within<T>(
  came: Promise<T>,
  still: T,
  { holdMs, signal }: { readonly holdMs: number; readonly signal: AbortSignal },
): Promise<T> {
  const { promise, resolve } = Promise.withResolvers<T>();
  const waits = () => resolve(still);
  const timer = setTimeout(waits, holdMs);
  signal.addEventListener("abort", waits, { once: true });
  // The call can leave while its card is still made ready.
  if (signal.aborted) waits();
  try {
    return await Promise.race([came, promise]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", waits);
  }
}

/** What came of a card, and whether that was a yes, which holds whatever the person writes after it. */
export interface CardEnded<Came> {
  readonly came: Came;
  readonly yes: boolean;
}

/** Whether a card of the turn is open. Its new applications and its messages share it. */
export interface Gate {
  taken: boolean;
}

export interface OneCard<Wanted, Came> {
  /** Shows the card, does what a yes to it means, and tells how it ended. */
  readonly ask: (wanted: Wanted) => Promise<CardEnded<Came>>;
  /** Why `wanted` gets no card, if so. One that has its answer already is not looked at. */
  readonly refuses: (wanted: Wanted) => Promise<Came | undefined>;
  /** Whether both are the same thing, as the agent can send it again. */
  readonly same: (one: Wanted, other: Wanted) => boolean;
  /** Whether a card that ended with no yes to `one` answers `other` too. */
  readonly closes: (one: Wanted, other: Wanted) => boolean;
  /** How many messages the person sent into the turn. A new one can change their mind. */
  readonly words: () => Promise<number>;
  /** The most cards of a turn. */
  readonly most: number;
  /** What the agent hears while a card is open, while another one is, and after the last. */
  readonly says: { readonly waits: Came; readonly another: Came; readonly noMore: Came };
  /** How long one call waits for the person. */
  readonly holdMs: number;
  readonly gate: Gate;
}

/** The cards of one kind in a turn. */
export function oneCard<Wanted, Came>(cards: OneCard<Wanted, Came>) {
  const { says, same, closes, holdMs, gate } = cards;
  const settled: (CardEnded<Came> & { readonly wanted: Wanted; readonly words: number })[] = [];
  let open: { readonly wanted: Wanted; readonly came: Promise<Came> } | undefined;
  let shown = 0;

  const answer = async (wanted: Wanted): Promise<Came> => {
    try {
      const ended = await cards.ask(wanted);
      const words = ended.yes ? Infinity : await cards.words();
      settled.push({ ...ended, wanted, words });
      return ended.came;
    } finally {
      open = undefined;
      gate.taken = false;
    }
  };
  return async (wanted: Wanted, signal: AbortSignal): Promise<Came> => {
    const [words, refused] = [await cards.words(), await cards.refuses(wanted)];
    // Nothing is waited for from here on, so no other call's card comes between.
    // What the person said yes to stays done, whatever they said since to another like it.
    const known = settled.filter((one) => (one.yes ? same : closes)(one.wanted, wanted));
    const before = known.find(({ yes }) => yes) ?? known.at(-1);
    if (before !== undefined && before.words >= words) return before.came;
    if (open === undefined) {
      if (refused !== undefined) return refused;
      if (shown === cards.most) return says.noMore;
      if (gate.taken) return says.another;
      gate.taken = true;
      shown += 1;
      open = { wanted, came: answer(wanted) };
    } else if (!same(open.wanted, wanted)) return says.another;
    return within(open.came, says.waits, { holdMs, signal });
  };
}
