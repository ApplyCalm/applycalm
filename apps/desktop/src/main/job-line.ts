// The line of applications that wait for a place among those the agent works on (T3_FEATURES §2). The
// next one starts once every turn of one at work is over: handed over, asked, done, failed or stopped.
// The agent starts none that waited since before a restart until the person asks.
import { moveInLine, type Waiting } from "@applycalm/core/waiting-line";
import type { LineStart } from "../shared/waiting-line.ts";
import { type Asker, checkStill, Refused, THE_PAGE } from "./asker.ts";
import type { Asks, LineUp } from "./job-next.ts";
import type { LineCalls } from "./line-calls.ts";
import { type Entries, keepsPress, lineEntries, type LineOptions } from "./line-entries.ts";
import { lineShown, restsIn, startsItself, stillRests } from "./line-shown.ts";
import { oneAtATime } from "./one-at-a-time.ts";

export interface JobLine extends LineCalls {
  readonly up: LineUp;
  /**
   * Whether a Hand back of `application` has to wait now, whose page is on `site`: every place is
   * taken, its page has no room or another agent is on that website.
   */
  readonly full: (application: number, site?: string) => boolean;
  /** Whether a turn of `application` is under way, also while it only starts or ends. */
  readonly atWork: (application: number) => boolean;
  /** Takes out what `phone` asked for, once the person removed it, and leaves Try again. */
  readonly leaveOf: (phone: number) => Promise<void>;
  /** Whether `application` waits for its turn, asked for since the app started. */
  readonly waits: (application: number) => boolean;
  /** Its place in the line as kept, or "out" once it left with no turn, whose turn is still due. */
  readonly placeOf: (application: number) => Promise<"waits" | "out" | undefined>;
  /**
   * The person used the page of `application`, so the agent takes it only on their Hand back. With
   * `sent` they sent its form, so no turn they asked for before goes on.
   */
  readonly used: (application: number, sent?: "sent") => Promise<void>;
  /**
   * Counts `application` as at work until the call this gives back, on `site` if it is on one, so
   * no other takes its place. It counts from here, whatever the workspace still saves.
   */
  readonly holds: (application: number, site?: string) => () => void;
  /**
   * Goes on with those of `applications` the app closed on, each only if it `stands` still. Whatever
   * is asked for from this call on comes after them.
   */
  readonly goOnWith: (
    applications: readonly number[],
    stands: (application: number) => Promise<boolean>,
  ) => Promise<void>;
  /** Whether the person used no page of `application` since this was asked. */
  readonly unusedSince: (application: number) => () => boolean;
  /** A page may have come free, so the next entry may start. */
  readonly next: () => Promise<void>;
  readonly forget: (application: number) => void;
}

/**
 * Counts the chains of turns of each application, and calls `free` once those of one are over, or
 * once one goes on at another website than before.
 */
function lineChains({ count, ends, asked, left, unstarted }: Entries, free: () => void) {
  const counts = (application: number, site: string | undefined) => {
    if (count(application, site)) free();
  };
  const enter = (application: number, site: string | undefined) => {
    asked.delete(application);
    left.delete(application);
    unstarted.delete(application);
    counts(application, site);
  };
  const leave = (application: number) => {
    if (ends(application)) free();
  };
  return { counts, enter, leave };
}

/** Starts the turns of an entry the line picked, and tells how they went. */
function beginsTurns(
  options: LineOptions,
  entries: Entries,
  { enter, leave }: Pick<ReturnType<typeof lineChains>, "enter" | "leave">,
) {
  const { changed, quitting } = options;
  const { asked, unstarted } = entries;
  return (one: Waiting, site: string | undefined) => {
    const { application } = one;
    const asks = asked.get(application) ?? {};
    const unused = entries.aloneSince(application);
    const before = options.latestRun(application);
    enter(application, site);
    const turns = async () => {
      try {
        await options.start(one, asks, unused);
      } finally {
        const began = quitting.now || options.latestRun(application) !== before;
        // The person's own entry, which a phone removed since had started, waits for their Continue.
        const waitsOn = one.phone === undefined && asks.pressed?.() === false;
        // A run takes the entry out as it begins. Any other has nothing to wait for.
        if (!began && !waitsOn) unstarted.add(application);
        leave(application);
        // Beside another one at work nothing else reads the line, and tells the page of this one.
        if (!began) changed(application);
      }
    };
    void turns().catch(options.failed);
  };
}

/** Starts the turns of the entries, one chain of turns in each place. */
function lineTurns(options: LineOptions, entries: Entries) {
  const { rests, changed, quitting } = options;
  const { chains, asked, placeLeft, coming } = entries;
  const steps = oneAtATime();
  const comesFree = async () => {
    coming.count += 1;
    await next().finally(() => (coming.count -= 1));
  };
  const { counts, enter, leave } = lineChains(
    entries,
    () => void comesFree().catch(options.failed),
  );
  const begin = beginsTurns(options, entries, { enter, leave });
  /** Fills each free place with the first entry that may start, as a step of `steps`. */
  const fill = async () => {
    if (quitting.now || !placeLeft()) return;
    const line = await entries.line();
    const { rests: atLimit, tries } = await restsIn(options, entries, line);
    const resting = new Map(atLimit);
    const sites = await entries.sitesOf(line.map(({ application }) => application));
    let began = false;
    for (const one of line) {
      const { application } = one;
      const site = sites.get(application);
      // A Hand back or a delete can have taken a place meanwhile, and its end asks for the next.
      if (quitting.now || !placeLeft()) return;
      const asks = asked.get(application);
      if (asks === undefined || chains.has(application)) continue;
      if (stillRests(resting.get(application), asks) !== undefined) continue;
      if (!entries.free(application, site)) continue;
      begin(one, site);
      began = true;
      // The others on its account wait for how its try ends.
      const others = tries.find((group) => group.has(application));
      for (const [other, rest] of others ?? []) resting.set(other, rest);
    }
    rests?.wake(resting.values(), next);
    if (!began && line[0] !== undefined) changed(line[0].application);
  };
  const next = () => steps.inTurn(fill);
  const up: LineUp = async (application, asks, turns) => {
    const alone = entries.aloneSince(application);
    const waits = async () => {
      const site = await entries.siteOf(application);
      const joined = await entries.joins(application, site, asks, alone);
      if (joined) asks.joined?.();
      else enter(application, site);
      return joined;
    };
    if (await steps.inTurn(waits)) return;
    try {
      await turns();
    } finally {
      leave(application);
    }
  };
  return { steps, begin, fill, next, up, counts, leave };
}
type Turns = ReturnType<typeof lineTurns>;

/**
 * Starts the entry of `application` as Start now does, in the line's own step, or puts it first
 * where it has to wait still. `alone` says that the person used no page of it since they pressed.
 */
function startsNow({ workspace, changed, rests }: LineOptions, entries: Entries, turns: Turns) {
  const { chains, asked } = entries;
  /** What its account waits for as they press. At a limit it is their word to try all the same. */
  const restsNow = async (application: number) =>
    (await rests?.of([application], [...chains.keys()]))?.rests.get(application);
  return async (application: number, asker: Asker, alone: () => boolean): Promise<LineStart> => {
    const byPhone = asker.phone !== undefined;
    checkStill(asker);
    const one = await entries.entry(application);
    const site = await entries.siteOf(application);
    if (!one || chains.has(application)) return "noRoom";
    const keeps = entries.roomFor(application) && (await keepsPress(workspace, one, byPhone));
    const rest = keeps ? await restsNow(application) : undefined;
    const signedOut = stillRests(rest, { anyway: true }) !== undefined;
    // After a restart nothing noted yet which page its turn takes.
    if (keeps) await entries.notesPage(one);
    // The person used its page since, so it leaves the line and nothing is said of its tab.
    if (!alone()) {
      await entries.drop(application, false);
      return "started";
    }
    if (!keeps) return "noRoom";
    const { phone, limit: _yes, ...due } = one;
    const was = asked.get(application);
    const { pressed: before, ...asks } = was ?? {};
    const again = !byPhone && phone?.again === true ? { again: true as const } : {};
    // With nobody signed in a start would only end there, so it keeps its place until someone is.
    const starts = !signedOut && entries.free(application, site);
    // One that waits still goes on without this phone when the person asked for it themselves.
    const persons = was !== undefined && before === undefined && !starts;
    const pressed = byPhone && !persons ? { pressed: asker.still } : {};
    const anyway = rest !== undefined && !signedOut ? { anyway: true as const } : {};
    asked.set(application, { ...asks, ...again, ...pressed, ...anyway });
    // A phone removed meanwhile starts nothing, and what it pressed waits for the person.
    checkStill(asker);
    if (starts) {
      turns.begin(byPhone && phone !== undefined ? { ...due, phone } : due, site);
      return "started";
    }
    if (!signedOut) {
      const first = (await entries.line()).find((other) => other.application !== application);
      if (first !== undefined) await workspace(moveInLine(application, first.application));
    }
    changed(application);
    return signedOut ? "signedOut" : "first";
  };
}

function lineCalls(options: LineOptions, entries: Entries, turns: Turns) {
  const { workspace, rests, changed, failed } = options;
  const { chains, asked, placeLeft } = entries;
  const { steps, fill, next } = turns;
  const starts = startsNow(options, entries, turns);
  const calls: LineCalls & Pick<JobLine, "goOnWith"> = {
    view: async () => {
      // One step at a time, so no request joins between the read and what it takes out.
      const shown = await steps.inTurn(() => lineShown(options, entries));
      if (!placeLeft()) return shown;
      // The step that was to start the next can have failed with the workspace.
      if (shown.entries.some(startsItself)) void next().catch(failed);
      // A pick on a page can have changed what it waits for, and that step sets the timer.
      else
        rests?.wake(
          shown.entries.flatMap((one) => one.rests ?? []),
          next,
        );
      return shown;
    },
    move: async (application, before, asker = THE_PAGE) => {
      checkStill(asker);
      const moved = await workspace(moveInLine(application, before));
      changed(application);
      // The page shows the line as it is now. The person at a phone is told that nothing moved.
      if (!moved && asker.phone !== undefined) throw new Refused("The line has changed since.");
    },
    remove: (application, still) =>
      steps.inTurn(async () => {
        if (chains.has(application) || still?.() === false) return;
        if ((await entries.entry(application)) !== undefined) await entries.drop(application);
      }),
    startNow: (application, asker = THE_PAGE) => {
      const alone = entries.aloneSince(application);
      return steps.inTurn(() => starts(application, asker, alone));
    },
    goOn: async (asker = THE_PAGE) => {
      const woken: Asks = asker.phone === undefined ? {} : { pressed: asker.still };
      await steps.inTurn(async () => {
        checkStill(asker);
        for (const one of await entries.line()) {
          if (asked.has(one.application) || chains.has(one.application)) continue;
          await entries.wake(one, woken);
          // While every place is taken none starts yet, and the page says they wait for one.
          changed(one.application);
        }
      });
      await next();
    },
    goOnWith: (applications, stands) =>
      steps.inTurn(async () => {
        // The last one first, each to the front, so they stand before those that waited then.
        for (const application of applications.toReversed()) {
          const alone = entries.aloneSince(application);
          if (chains.has(application) || !(await stands(application))) continue;
          await entries.join(application, { front: true });
          if (!alone()) await entries.drop(application, false);
        }
        await fill();
      }),
  };
  return calls;
}

export function jobLine(options: LineOptions): JobLine {
  const entries = lineEntries(options);
  const { chains, asked, left, takesPage, uses, sends, unstarted } = entries;
  const turns = lineTurns(options, entries);
  return {
    ...lineCalls(options, entries, turns),
    up: turns.up,
    next: turns.next,
    // One that waits keeps its place, as a delete can fail and a Hand back can start nothing.
    holds: (application, site) => {
      turns.counts(application, site);
      return () => turns.leave(application);
    },
    full: (application, site) => !chains.has(application) && !entries.free(application, site),
    atWork: (application) => chains.has(application),
    leaveOf: (phone) =>
      turns.steps.inTurn(async () => {
        for (const one of await entries.line()) {
          if (one.phone?.id !== phone || chains.has(one.application)) continue;
          await options.refused(one.application);
          await entries.drop(one.application);
        }
      }),
    waits: (application) => asked.has(application),
    placeOf: async (application) => {
      if (chains.has(application)) return undefined;
      const entry = await turns.steps.inTurn(() => entries.entry(application));
      if (entry !== undefined) return "waits";
      return left.has(application) ? "out" : undefined;
    },
    used: async (application, sent) => {
      uses.add(application);
      if (sent !== undefined) sends.add(application);
      // Asked at every press in a page, and few are of one that waits.
      if (!asked.has(application)) return;
      if (sent === undefined && takesPage.get(application) !== true) return;
      // Forgotten at once, so a step that picks the next to start cannot pick it.
      asked.delete(application);
      // The browser's bar offers Hand back for it.
      await turns.steps.inTurn(() => entries.drop(application, false));
    },
    unusedSince: uses.unusedSince,
    forget: (application) => {
      for (const noted of [asked, left, takesPage, uses, sends, unstarted])
        noted.delete(application);
    },
  };
}
