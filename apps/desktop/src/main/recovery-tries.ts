// How often the app's window may come back by itself before the app asks the person, with the count
// and the time T3 Code's DesktopWindow.ts uses.
const MOST_TRIES = 3;
const TRIES_WITHIN_MS = 60_000;

/** The tries to bring the page back within the last minute, by the times of `now`. */
export function recoveryTries(now: () => number) {
  let tries: readonly number[] = [];
  return {
    /** Takes one more try, or gives false when the last minute had as many as it may. */
    take: (): boolean => {
      const at = now();
      tries = tries.filter((earlier) => at - earlier < TRIES_WITHIN_MS);
      if (tries.length >= MOST_TRIES) return false;
      tries = [...tries, at];
      return true;
    },
    /** Starts to count anew, as the person asks for the page. */
    forget: (): void => {
      tries = [];
    },
  };
}
