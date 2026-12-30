// Which pages an act of the agent's may have reached, so it ends the person's press there and in no
// other tab (ARCHITECTURE §4.4). A change here is the owner's to read line by line (rule 28).

/** An act of the agent's that runs now. */
interface Act<P> {
  readonly page: P;
  /** Every page it could reach at any moment since it began. */
  readonly reached: Set<P>;
  /** Whether its page could not be read at some moment, so it may have reached any. */
  everywhere: boolean;
}

export interface ActMarks<P> {
  /** How many starts and ends of acts there were, which a press keeps to be asked about later. */
  readonly now: () => number;
  /** An act on `page` begins, until what this returns runs. */
  readonly starts: (page: P) => () => void;
  /** Whether an act runs now that may reach `page`. */
  readonly runs: (page: P) => boolean;
  /** Whether an act that may reach `page` began or ended after `count`. */
  readonly since: (page: P, count: number) => boolean;
  /** Whether an act runs on any page, or one began or ended after `count`. */
  readonly anywhere: (count: number) => boolean;
  /** `page` shows something else or opened a tab, so what was done to it may reach other pages. */
  readonly changed: (page: P) => void;
  /** `opened` begins with what the agent did to `opener`, also where neither reaches the other. */
  readonly carries: (opener: P, opened: P) => void;
}

/**
 * Follows the acts of the agent's over pages of which `groupOf` gives those whose scripts reach each
 * other now, `page` among them, or undefined when the page cannot be read.
 */
export function actMarks<P extends object>(
  groupOf: (page: P) => readonly P[] | undefined,
): ActMarks<P> {
  let count = 0;
  // The count of the last act that may have reached each page, and of the last that may be anywhere.
  const marks = new WeakMap<P, number>();
  let everywhere = 0;
  const running = new Set<Act<P>>();
  /** Notes where `act` reaches now, which a press made before it did does not outlast. */
  const reaches = (act: Act<P>) => {
    const group = groupOf(act.page);
    if (group === undefined && !act.everywhere) {
      act.everywhere = true;
      everywhere = count += 1;
    }
    const comes = (group ?? []).filter((page) => !act.reached.has(page));
    if (comes.length > 0) count += 1;
    for (const page of comes) {
      act.reached.add(page);
      marks.set(page, count);
    }
  };
  /** What was done to one page of a group may reach each other one from now on. */
  const spreads = (page: P) => {
    for (const act of running) reaches(act);
    const group = groupOf(page) ?? [page];
    const latest = Math.max(...group.map((one) => marks.get(one) ?? 0));
    for (const one of group) marks.set(one, latest);
  };
  return {
    now: () => count,
    starts: (page) => {
      const act: Act<P> = { page, reached: new Set([page]), everywhere: false };
      count += 1;
      marks.set(page, count);
      running.add(act);
      reaches(act);
      return () => {
        if (!running.has(act)) return;
        reaches(act);
        running.delete(act);
        // A press noted beside it is older than what its page may still do once it reaches another.
        count += 1;
        for (const one of act.reached) marks.set(one, count);
        if (act.everywhere) everywhere = count;
      };
    },
    runs: (page) => {
      for (const act of running) reaches(act);
      return [...running].some((act) => act.everywhere || act.reached.has(page));
    },
    since: (page, before) => {
      spreads(page);
      return Math.max(marks.get(page) ?? 0, everywhere) > before;
    },
    anywhere: (before) => running.size > 0 || count > before,
    changed: spreads,
    carries: (opener, opened) => {
      spreads(opener);
      marks.set(opened, Math.max(marks.get(opener) ?? 0, marks.get(opened) ?? 0));
      for (const act of running) if (act.reached.has(opener)) act.reached.add(opened);
    },
  };
}
