// Which Codex sign-in runs now, and on which row a press on its page answers. Each answer comes
// through its own IPC reply, so it can come after the sign-in ended or a newer one began.

/** A sign-in on a row, from the person's press until it ends. */
export interface SignInTurn {
  /** Ends it, unless a newer sign-in began since. Gives whether it still led. */
  readonly end: () => boolean;
}

export interface SignInTurns {
  readonly begin: (key: string) => SignInTurn;
  /** The row whose sign-in runs now. */
  readonly running: () => string | undefined;
  /** A press on the page of the sign-in running now. Gives the row its answer speaks on, if any. */
  readonly press: () => () => string | undefined;
}

export function signInTurns(): SignInTurns {
  // Each sign-in is its own object, so a newer sign-in to the same row is told apart.
  let running: { readonly key: string } | undefined;
  let presses = 0;
  return {
    begin: (key) => {
      const mine = { key };
      running = mine;
      return {
        end: () => {
          if (running !== mine) return false;
          running = undefined;
          return true;
        },
      };
    },
    running: () => running?.key,
    press: () => {
      presses += 1;
      const pressed = presses;
      const sign = running;
      return () =>
        sign !== undefined && sign === running && pressed === presses ? sign.key : undefined;
    },
  };
}
