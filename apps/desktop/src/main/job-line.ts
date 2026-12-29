// The line of applications that wait for the one the agent works on (T3_FEATURES §2). The next one
// starts once every turn of the running one is over: handed over, asked, done, failed or stopped.
// The agent starts none that waited since before a restart until the person asks.
import { dueTurn } from "@applycalm/core/fit";
import { leaveLine } from "@applycalm/core/leave-line";
import { changeStatus } from "@applycalm/core/runs";
import {
  askedNow,
  joinLine,
  type Joins,
  moveInLine,
  type Waiting,
  waitingLine,
} from "@applycalm/core/waiting-line";
import type { LineEntry, WaitingLine } from "../shared/waiting-line.ts";
import { type Asker, checkStill, Refused, THE_PAGE } from "./asker.ts";
import type { Asks, LineUp } from "./job-next.ts";
import type { KeptPages } from "./kept-tabs.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Recipient } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface LineOptions {
  readonly workspace: Workspace;
  readonly kept: Pick<KeptPages, "room" | "waiting" | "holders">;
  /** Tells the page to read the line again. */
  readonly changed: (application: number) => void;
  readonly failed: (error: unknown) => void;
  readonly quitting: { readonly now: boolean };
  /** The latest run of an application that began since the app started. */
  readonly latestRun: (application: number) => unknown;
  /**
   * Runs the turns an entry is due. One still at work gives way to it. `unused` tells whether the
   * person left alone, since it began, the page such a turn takes.
   */
  readonly start: (one: Waiting, asks: Asks, unused: () => boolean) => Promise<void>;
  /** Leaves Try again on the computer for a phone that may start no turn of an application any more. */
  readonly refused: (application: number) => Promise<void>;
}

/**
 * What the person does with the line, each a plain call for the page or for a phone. A phone's
 * fails when the person removed it by the time its step comes.
 */
export interface LineCalls {
  readonly view: () => Promise<WaitingLine>;
  /** Moves an entry to right before `before`, or to the end when it is null. */
  readonly move: (application: number, before: number | null, asker?: Asker) => Promise<void>;
  /** Takes an entry out, if whoever asks may `still` do so by then. Its turn stays due. */
  readonly remove: (application: number, still?: () => boolean) => Promise<void>;
  /** Starts an entry ahead of the others, and answers whether a tab was free for it. */
  readonly startNow: (application: number, asker?: Asker) => Promise<boolean>;
  /** Goes on with the entries that waited as the app closed. */
  readonly goOn: (asker?: Asker) => Promise<void>;
}

/**
 * `line`, whose failed presses go to `failed`, as the page's other buttons report theirs. A phone
 * hears of its own as well.
 */
export const reported = (line: LineCalls, failed: (error: unknown) => void): LineCalls => ({
  view: line.view,
  move: (application, before, asker = THE_PAGE) =>
    line.move(application, before, asker).catch(asker.failed(failed)),
  remove: (...one) => line.remove(...one).catch(failed),
  startNow: (application, asker = THE_PAGE) =>
    line.startNow(application, asker).catch((error: unknown) => {
      asker.failed(failed)(error);
      return false;
    }),
  goOn: (asker = THE_PAGE) => line.goOn(asker).catch(asker.failed(failed)),
});

export interface JobLine extends LineCalls {
  readonly up: LineUp;
  /** Whether a request of `application` has to wait now. */
  readonly full: (application: number) => boolean;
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
   * Counts `application` as at work until the call this gives back, so none of the line starts.
   * It counts from here, whatever the workspace still saves.
   */
  readonly holds: (application: number) => () => void;
  /** Whether the person used no page of `application` since this was asked. */
  readonly unusedSince: (application: number) => () => boolean;
  /** A page may have come free, so the next entry may start. */
  readonly next: () => Promise<void>;
  readonly forget: (application: number) => void;
}

/** The person's presses in the pages of each application: a mark that each of them changes. */
function pageUses() {
  const marks = new Map<number, symbol>();
  const add = (application: number) => void marks.set(application, Symbol("use"));
  return {
    add,
    unusedSince: (application: number) => {
      if (!marks.has(application)) add(application);
      const before = marks.get(application);
      return () => marks.get(application) === before;
    },
    /** A deleted application has no page any more, so none of them was left alone. */
    delete: (application: number) => void marks.delete(application),
  };
}

/** What this start of the app knows of the applications at work and in the line. */
const lineKnown = () => ({
  // How many chains of turns of each application are not over yet.
  chains: new Map<number, number>(),
  // What each entry asked for since the app started. An entry of an earlier run of the app has none.
  asked: new Map<number, Asks>(),
  // Those that left the line with no turn, so nothing else says their turn is still due.
  left: new Set<number>(),
  // Those whose start began no run, so nothing else takes them out of the line.
  unstarted: new Set<number>(),
  // Those whose turn takes a page the person may be using. Any other opens a page of its own.
  takesPage: new Map<number, boolean>(),
  uses: pageUses(),
  sends: pageUses(),
});

/** Notes what an application asked for, once its entry is kept, beside what it asked `before`. */
const wakes =
  (workspace: Workspace, { asked, left, takesPage }: ReturnType<typeof lineKnown>) =>
  async (
    { application, handedBack }: Pick<Waiting, "application" | "handedBack">,
    asks: Asks,
    before: "keep" | "drop" = "keep",
  ) => {
    const due = await workspace(dueTurn(application));
    takesPage.set(application, handedBack || due === "fill");
    asked.set(application, { ...(before === "keep" ? asked.get(application) : {}), ...asks });
    left.delete(application);
  };

/** What a search was asked for with, as the line keeps it. */
const searched = ({ searchModel, searchAccount }: Exclude<Recipient, string>) => ({
  searchModel,
  ...(searchAccount === undefined ? {} : { searchAccount }),
});

/** What the line keeps of a request on an application, given its entry until now. */
function joinsAs(
  { front, handedBack, chosen, confirmed, phone, leavesTab, limit }: Asks,
  before: Waiting | undefined,
): Joins {
  const recipient = confirmed?.recipient;
  const tries = leavesTab === true || before?.phone?.again === true;
  return {
    ...(front === undefined ? {} : { front }),
    ...(handedBack === undefined ? {} : { handedBack }),
    ...(chosen === undefined ? {} : { chosen }),
    ...(limit === undefined ? {} : { limit }),
    ...(typeof recipient === "object" ? searched(recipient) : {}),
    ...(phone === undefined ? {} : { phone: { id: phone, ...(tries ? { again: true } : {}) } }),
  };
}

/** The line as the workspace keeps it, less the entries whose turn is over or never began. */
function lineKept(
  { workspace, changed }: LineOptions,
  { chains, asked, left, unstarted }: ReturnType<typeof lineKnown>,
) {
  const drop = async (application: number, noted = true) => {
    await workspace(leaveLine(application));
    await workspace(changeStatus(application, "needs_you", ["in_progress"]));
    asked.delete(application);
    if (noted) left.add(application);
    changed(application);
  };
  /** The line as kept. An application the person moved, settled or snoozed left it since. */
  const line = async () => {
    // What a phone's Continue woke waits for the person's own again, once they removed the phone.
    for (const [application, { pressed }] of asked)
      if (pressed?.() === false && asked.delete(application)) changed(application);
    const [before, over] = [[...asked.keys()], [...unstarted]];
    const entries = await workspace(waitingLine);
    const waiting = new Set(entries.map((one) => one.application));
    for (const application of before)
      if (!waiting.has(application) && asked.delete(application)) left.add(application);
    // Dropped here and not as the start failed, since the workspace may have failed it.
    for (const application of over) {
      // It starts or was asked for again since, which is not this start's to take out.
      if (chains.has(application) || !unstarted.has(application)) continue;
      if (waiting.delete(application)) await drop(application);
      else left.add(application);
      unstarted.delete(application);
    }
    return entries.filter((one) => waiting.has(one.application));
  };
  return { drop, line };
}

/**
 * Keeps a press of Start now on `one` before its turn starts, with no yes for a reset, as that is for
 * one agent only. A phone's press leaves it whose it was, and one at the computer makes it the
 * person's. False means that it left the line since, and stays out.
 */
async function keepsPress(
  workspace: Workspace,
  { application, limit, phone }: Waiting,
  byPhone: boolean,
): Promise<boolean> {
  if (limit === undefined && (byPhone || phone === undefined)) return true;
  return workspace(askedNow(application, byPhone && phone !== undefined ? { phone } : {}));
}

/** Who is at work and who waits: the line as kept, and what is known of it. */
function lineEntries(options: LineOptions) {
  const { workspace, kept, changed } = options;
  const known = lineKnown();
  const { chains, asked, takesPage, uses, sends, unstarted } = known;
  const { drop, line } = lineKept(options, known);
  const wake = wakes(workspace, known);
  const entry = async (application: number) =>
    (await line()).find((one) => one.application === application);
  const join = async (application: number, asks: Asks) => {
    unstarted.delete(application);
    const before = await entry(application);
    const phones = asks.phone !== undefined;
    // What the person asked for at the computer stays theirs, whatever a phone asks since.
    const was = asked.get(application);
    const theirs = phones && before?.phone === undefined && was && !was.pressed;
    const yes = before?.limit === undefined ? {} : { limit: before.limit };
    const given: Asks = theirs ? yes : asks;
    await workspace(joinLine(application, joinsAs(given, before)));
    const one = await entry(application);
    // They ask for it at the computer now, so nothing a phone asked for counts any more.
    const phoned = before?.phone !== undefined || was?.phone !== undefined;
    const taken = !phones && phoned;
    // Whoever asks now asks for the turn itself, whichever phone woke the entry before.
    const wakesIt: Asks = { ...given, pressed: undefined };
    if (one !== undefined) await wake(one, wakesIt, taken ? "drop" : "keep");
    changed(application);
  };
  /** Keeps a request that still stands. One of a phone that may do nothing more leaves Try again. */
  const joinStanding = async (application: number, asks: Asks) => {
    const refused = asks.allowed?.() === false;
    if (refused && (await entry(application)) === undefined) await options.refused(application);
    // One the person stopped or moved since joins nothing.
    else if (!refused && asks.stands?.() !== false) await join(application, asks);
  };
  const free = (application: number) => chains.size === 0 && kept.room(application);
  /** Whether the person left alone, since this was asked, what a turn of `application` takes. */
  const aloneSince = (application: number) => {
    const [unused, unsent] = [uses.unusedSince(application), sends.unusedSince(application)];
    // A turn that opens a page of its own stops only for a form the person sent since.
    return () => (takesPage.get(application) === true ? unused() : unsent());
  };
  return {
    ...known,
    line,
    drop,
    wake,
    aloneSince,
    /** Puts `application` in the line, or answers that its turns may run now. */
    joins: async (application: number, asks: Asks, alone: () => boolean): Promise<boolean> => {
      if (asks.atOnce === true) return false;
      if (free(application)) {
        const one = asks.phone === undefined ? await entry(application) : undefined;
        if (one !== undefined) await keepsPress(workspace, one, false);
        // A Hand back can have taken the line meanwhile, so it is asked again.
        if (free(application)) return false;
      }
      const due = await workspace(dueTurn(application));
      if (due === "none" || due === "noCv") return false;
      await joinStanding(application, asks);
      if (!alone()) await drop(application, false);
      return true;
    },
    entry,
    /** Whether a turn of `application` may start: no other is at work, and its form has a tab. */
    free,
  };
}
type Entries = ReturnType<typeof lineEntries>;

/** Counts the chains of turns of each application, and calls `free` once those of one are over. */
function lineChains({ chains, asked, left, unstarted }: Entries, free: () => void) {
  const count = (application: number) =>
    void chains.set(application, (chains.get(application) ?? 0) + 1);
  const enter = (application: number) => {
    asked.delete(application);
    left.delete(application);
    unstarted.delete(application);
    count(application);
  };
  const leave = (application: number) => {
    const others = (chains.get(application) ?? 1) - 1;
    chains.set(application, others);
    if (others > 0) return;
    chains.delete(application);
    free();
  };
  return { count, enter, leave };
}

/** Starts the turns of the entries, one chain of turns at a time. */
function lineTurns(options: LineOptions, entries: Entries) {
  const { kept, changed, quitting } = options;
  const { chains, asked, unstarted } = entries;
  const steps = oneAtATime();
  const { count, enter, leave } = lineChains(entries, () => void next().catch(options.failed));
  const begin = (one: Waiting) => {
    const { application } = one;
    const asks = asked.get(application) ?? {};
    const unused = entries.aloneSince(application);
    const before = options.latestRun(application);
    enter(application);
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
  const next = () =>
    steps.inTurn(async () => {
      if (quitting.now || chains.size > 0) return;
      const line = await entries.line();
      // A Hand back or a delete can have taken the line meanwhile, and its end asks for the next.
      if (quitting.now || chains.size > 0) return;
      const one = line.find(({ application }) => asked.has(application) && kept.room(application));
      if (one !== undefined) begin(one);
      else if (line[0] !== undefined) changed(line[0].application);
    });
  const up: LineUp = async (application, asks, turns) => {
    const alone = entries.aloneSince(application);
    const waits = async () => {
      if (!chains.has(application) && (await entries.joins(application, asks, alone))) return true;
      enter(application);
      return false;
    };
    if (chains.has(application)) enter(application);
    else if (await steps.inTurn(waits)) return;
    try {
      await turns();
    } finally {
      leave(application);
    }
  };
  // One that waits keeps its place, as a delete can fail and a Hand back can start nothing.
  const holds = (application: number) => {
    count(application);
    return () => leave(application);
  };
  return { steps, begin, next, up, holds };
}
type Turns = ReturnType<typeof lineTurns>;

/** The line as the page shows it. */
async function lineShown({ kept }: LineOptions, entries: Entries): Promise<WaitingLine> {
  const { chains, asked } = entries;
  const line = await entries.line();
  const running = [...chains.keys()][0];
  const why = (application: number): LineEntry["why"] => {
    if (!asked.has(application)) return "restart";
    return running === undefined && !kept.room(application) ? "forms" : "turn";
  };
  const waits = line
    .filter(({ application }) => !chains.has(application))
    .map(({ application }) => ({
      application: String(application),
      why: why(application),
      room: kept.room(application),
    }));
  // Which one to finish matters only to one that finds no room.
  const holders = waits.every(({ room }) => room) ? [] : kept.holders(running);
  return {
    running: running === undefined ? null : String(running),
    pages: kept.waiting(running),
    ...(holders.length === 0 ? {} : { holders: holders.map(String) }),
    entries: waits,
  };
}

function lineCalls(options: LineOptions, entries: Entries, { steps, begin, next }: Turns) {
  const { workspace, kept, changed, failed } = options;
  const { chains, asked } = entries;
  const calls: LineCalls = {
    view: async () => {
      // One step at a time, so no request joins between the read and what it takes out.
      const shown = await steps.inTurn(() => lineShown(options, entries));
      // The step that was to start the next can have failed with the workspace.
      const stands = shown.running === null && shown.entries.some(({ why }) => why === "turn");
      if (stands) void next().catch(failed);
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
      // Only for one that waits, as a phone can ask for an application there is none of.
      const alone = asked.has(application) ? entries.aloneSince(application) : undefined;
      const byPhone = asker.phone !== undefined;
      return steps.inTurn(async () => {
        checkStill(asker);
        const one = await entries.entry(application);
        const free = one && !chains.has(application) && kept.room(application);
        const keeps = free && (await keepsPress(workspace, one, byPhone));
        // The person used its page since, so it leaves the line and nothing is said of its tab.
        if (alone?.() === false) return true;
        if (!one || !keeps) return false;
        const { phone, limit: _yes, ...theirs } = one;
        const { pressed: _phones, ...asks } = asked.get(application) ?? {};
        const again = !byPhone && phone?.again === true ? { again: true as const } : {};
        asked.set(application, { ...asks, ...again, ...(byPhone ? { pressed: asker.still } : {}) });
        // A phone removed meanwhile starts nothing, and what it pressed waits for the person.
        checkStill(asker);
        begin(byPhone && phone !== undefined ? { ...theirs, phone } : theirs);
        return true;
      });
    },
    goOn: async (asker = THE_PAGE) => {
      const woken: Asks = asker.phone === undefined ? {} : { pressed: asker.still };
      await steps.inTurn(async () => {
        checkStill(asker);
        for (const one of await entries.line()) {
          if (asked.has(one.application) || chains.has(one.application)) continue;
          await entries.wake(one, woken);
          // While another turn works none starts yet, and the page says they wait for it.
          changed(one.application);
        }
      });
      await next();
    },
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
    holds: turns.holds,
    full: (application) => !chains.has(application) && !entries.free(application),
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
