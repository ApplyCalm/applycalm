// Tells of each follow-up reminder the morning it comes due (ROADMAP, Phase 5): one timer waits for
// the next day, and what came due while the app was closed is told of once, together, at the start.
import { plannedFollowUp } from "@applycalm/core/agent-plans";
import { type FollowUp, listFollowUps, takeDue, tellAgain } from "@applycalm/core/follow-ups";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { dayAfter, dueAt, isDue } from "../shared/follow-ups.ts";
import { followUpDaysOf, noticesOf, type Settings } from "../shared/settings.ts";
import type { Banner } from "./notices.ts";
import type { Workspace } from "./workspace.ts";

/** The longest a timer waits, which counts its milliseconds in 31 bits. */
export const LONGEST_WAIT_MS = 2 ** 31 - 1;
// How long after a failed look it runs once more.
const AGAIN_MS = 5000;

/**
 * The day the reminder of `application`, sent now, falls on, or undefined when they are off. The
 * days an agent planned for it take the place of those in Settings.
 */
const firstReminder = (settings: Settings, application: number) =>
  Effect.gen(function* () {
    const usual = followUpDaysOf(settings);
    if (usual === 0) return undefined;
    const days = (yield* plannedFollowUp(application)) ?? usual;
    return dayAfter(new Date(yield* Clock.currentTimeMillis), days);
  });

/**
 * Moves `application` out of work by `move`, which gets the day of its reminder. Both are one step,
 * so the person's change of the planned days comes before both or is refused.
 */
export const movesReminded = <A, E, R>(
  settings: Settings,
  application: number,
  move: (day: string | undefined) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(SqlClient.SqlClient, (sql) =>
    sql.withTransaction(Effect.flatMap(firstReminder(settings, application), move)),
  );

export interface FollowUpWatchOptions {
  readonly workspace: Workspace;
  readonly settings: () => Settings;
  /** Draws one notification about all of `applications`, or calls `failed` when none showed. */
  readonly banner: (
    applications: readonly number[],
    sound: boolean,
    press: () => void,
    failed: () => void,
  ) => Banner;
  readonly beep: () => void;
  /** Opens the application of the notification pressed, or the list when it was about several. */
  readonly open: (application: number | undefined) => void;
  /** Tells the page that the reminder of `application` came due. */
  readonly due: (application: number) => void;
  readonly failed: (error: unknown) => void;
  /** Whether the window is gone, as when the app quits, and a notification would go with it. */
  readonly gone: () => boolean;
  /** Runs `then` once after `ms`, and answers the way to call it off. */
  readonly later: (then: () => Promise<void>, ms: number) => () => void;
}

export interface FollowUpWatch {
  /** Tells of what came due while the app was closed, and waits for the next day from now on. */
  readonly start: () => Promise<void>;
  /** Looks again after a change, or after the computer woke. It does nothing before the start. */
  readonly look: () => Promise<void>;
}

const readNow = Effect.all({ at: Clock.currentTimeMillis, reminders: listFollowUps });

/** Tells of what is due and not told of yet, in one notification, as the person's settings say. */
async function tellDue(
  options: FollowUpWatchOptions,
  shown: Map<Banner, readonly number[]>,
  notShown: (due: readonly number[]) => void,
) {
  const settings = options.settings();
  const mode = noticesOf(settings);
  if (followUpDaysOf(settings) === 0 || mode === "off") return;
  const taking = Effect.flatMap(Clock.currentTimeMillis, (at) =>
    takeDue((day) => isDue(day, new Date(at))),
  );
  const due = await options.workspace(taking);
  if (due.length === 0) return;
  if (mode === "sound") {
    options.beep();
    return;
  }
  const press = () => {
    shown.delete(banner);
    banner.close();
    options.open(due.length === 1 ? due[0] : undefined);
  };
  const banner = options.banner(due, mode === "both", press, () => notShown(due));
  // Kept, so the system's notification still hears a press on it later.
  shown.set(banner, due);
}

/** Closes each notification whose reminders are all over. */
function closeOver(shown: Map<Banner, readonly number[]>, due: ReadonlySet<number>) {
  for (const [banner, about] of shown)
    if (!about.some((application) => due.has(application))) {
      shown.delete(banner);
      banner.close();
    }
}

export function followUpWatch(options: FollowUpWatchOptions): FollowUpWatch {
  const { workspace } = options;
  const shown = new Map<Banner, readonly number[]>();
  let started = false;
  let failedBefore = false;
  // A system that shows none fails each time, so only a new day or a start tries again.
  let refused = false;
  let known: ReadonlySet<number> | undefined;
  let callOff: (() => void) | undefined;
  // One look at a time, so a day the person just changed is never read as it was.
  let last: Promise<void> = Promise.resolve();

  const follow = (due: ReadonlySet<number>) => {
    // The page read what was due as it opened, so only what comes later is told to it.
    for (const application of due)
      if (known?.has(application) === false) {
        refused = false;
        options.due(application);
      }
    known = due;
    closeOver(shown, due);
  };
  const notShown = (due: readonly number[]) => {
    refused = true;
    last = last.then(() => workspace(tellAgain(due))).catch(options.failed);
  };
  const wait = (ms: number) => {
    callOff?.();
    callOff = options.later(look, Math.min(ms, LONGEST_WAIT_MS));
  };
  const waitFor = (next: FollowUp | undefined, now: Date) => {
    if (next === undefined) callOff?.();
    else wait(dueAt(next.dueOn).getTime() - now.getTime());
  };
  const check = async () => {
    if (options.gone()) return;
    const { at, reminders } = await workspace(readNow);
    const now = new Date(at);
    const due = reminders.filter(({ dueOn }) => isDue(dueOn, now));
    follow(new Set(due.map(({ application }) => application)));
    if (!refused) await tellDue(options, shown, notShown);
    waitFor(
      reminders.find(({ dueOn }) => !isDue(dueOn, now)),
      now,
    );
    failedBefore = false;
  };
  const stopped = (error: unknown) => {
    if (failedBefore) options.failed(error);
    else wait(AGAIN_MS);
    failedBefore = !failedBefore;
  };
  function look(): Promise<void> {
    if (started) last = last.then(check).catch(stopped);
    return last;
  }
  return {
    start: () => {
      started = true;
      return look();
    },
    look,
  };
}
