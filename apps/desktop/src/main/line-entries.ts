// Who is at work and who waits: the line as the workspace keeps it, and what this start of the app
// knows of each application (T3_FEATURES §2). job-line.ts starts their turns.
import { dueTurn } from "@applycalm/core/fit";
import { leaveLine } from "@applycalm/core/leave-line";
import { whole } from "@applycalm/core/messages";
import { leftToContinue } from "@applycalm/core/resume";
import { changeStatus } from "@applycalm/core/runs";
import {
  askedNow,
  joinLine,
  type Joins,
  type Waiting,
  waitingLine,
} from "@applycalm/core/waiting-line";
import { Effect } from "effect";
import type { Asks } from "./job-next.ts";
import type { KeptPages } from "./kept-tabs.ts";
import { linePlaces, type PlaceOptions } from "./line-places.ts";
import type { LineRests } from "./line-rests.ts";
import type { Recipient } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface LineOptions extends PlaceOptions {
  readonly kept: Pick<KeptPages, "room" | "waiting" | "holders">;
  /** Which entries wait for a usage limit. Without it none does. */
  readonly rests?: LineRests | undefined;
  /** Tells the page to read the line again. */
  readonly changed: (application: number) => void;
  readonly failed: (error: unknown) => void;
  /** Whether the app quits, and the applications the person deleted. */
  readonly quitting: { readonly now: boolean; readonly deleted: ReadonlySet<number> };
  /** The latest run of an application that began since the app started. */
  readonly latestRun: (application: number) => unknown;
  /**
   * Runs the turns an entry is due. `unused` tells whether the person left alone, since it began,
   * the page such a turn takes.
   */
  readonly start: (one: Waiting, asks: Asks, unused: () => boolean) => Promise<void>;
  /** Leaves Try again on the computer for a phone that may start no turn of an application any more. */
  readonly refused: (application: number) => Promise<void>;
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
const lineKnown = (options: PlaceOptions) => ({
  ...linePlaces(options),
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
  // How many places came free whose next application is not picked yet.
  coming: { count: 0 },
});

/** Notes whether the turn an entry is due takes a page the person may be using. */
const notesPage =
  (workspace: Workspace, { takesPage }: ReturnType<typeof lineKnown>) =>
  async ({ application, handedBack }: Pick<Waiting, "application" | "handedBack">) => {
    const due = await workspace(dueTurn(application));
    takesPage.set(application, handedBack || due === "fill");
  };

/** Notes what an application asked for, once its entry is kept, beside what it asked `before`. */
const wakes =
  (workspace: Workspace, known: ReturnType<typeof lineKnown>) =>
  async (
    one: Pick<Waiting, "application" | "handedBack">,
    asks: Asks,
    before: "keep" | "drop" = "keep",
  ) => {
    const { asked, left } = known;
    const { application } = one;
    await notesPage(workspace, known)(one);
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

/** Takes `application` out of the line, whole or not at all, and leaves it to the person. */
const leaves = (application: number) =>
  whole(
    Effect.gen(function* () {
      yield* leaveLine(application);
      yield* changeStatus(application, "needs_you", ["in_progress"]);
      // The app may have closed on its last run, which the next start goes on with by itself.
      yield* leftToContinue(application);
    }),
  );

/** The line as the workspace keeps it, less the entries whose turn is over or never began. */
function lineKept(
  { workspace, changed }: LineOptions,
  { chains, asked, left, unstarted }: ReturnType<typeof lineKnown>,
) {
  const drop = async (application: number, noted = true) => {
    await workspace(leaves(application));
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
export async function keepsPress(
  workspace: Workspace,
  { application, limit, phone }: Waiting,
  byPhone: boolean,
): Promise<boolean> {
  if (limit === undefined && (byPhone || phone === undefined)) return true;
  return workspace(askedNow(application, byPhone && phone !== undefined ? { phone } : {}));
}

/** What a request asks of the line before its turns run. */
interface Joining {
  readonly entry: (application: number) => Promise<Waiting | undefined>;
  readonly free: (application: number, site: string | undefined) => boolean;
  /** Keeps a request that still stands. */
  readonly joinStanding: (application: number, asks: Asks) => Promise<void>;
  readonly drop: (application: number, noted: boolean) => Promise<void>;
  /** Whether another one at work tries the AI account of `application`, which was at its limit. */
  readonly triedBeside: (application: number) => Promise<boolean>;
}

/**
 * Puts an application in the line, or answers that its turns may run now. One at work waits only for
 * a website another agent is on, as when its search found the job there.
 */
const lineJoins =
  (
    workspace: Workspace,
    { chains, asked, coming, besideOn }: ReturnType<typeof lineKnown>,
    { entry, free, joinStanding, drop, triedBeside }: Joining,
  ) =>
  async (
    application: number,
    site: string | undefined,
    asks: Asks,
    alone: () => boolean,
  ): Promise<boolean> => {
    const works = chains.has(application);
    if (works && besideOn(application, site) === undefined) return false;
    // A place that just came free is for those who waited for it.
    const passes = coming.count > 0 && asked.size > 0;
    if (!works && !passes && !(await triedBeside(application)) && free(application, site)) {
      const one = asks.phone === undefined ? await entry(application) : undefined;
      if (one !== undefined) await keepsPress(workspace, one, false);
      // A Hand back can have taken the line meanwhile, so it is asked again.
      if (free(application, site)) return false;
    }
    const due = await workspace(dueTurn(application));
    if (due === "none" || due === "noCv") return false;
    await joinStanding(application, works ? { ...asks, front: true } : asks);
    if (!alone()) await drop(application, false);
    return true;
  };

/** What a start of an application finds of those at work. */
const startsOf = (
  { kept, rests }: LineOptions,
  { chains, placeLeft, besideOn }: ReturnType<typeof lineKnown>,
) => {
  // One at work that has no tabs yet takes some that are free now.
  const roomFor = (application: number) => kept.room(application, [...chains.keys()]);
  return {
    roomFor,
    /** Whether its account is just being tried again, by one at work. */
    triedBeside: async (application: number) => {
      if (chains.size === 0) return false;
      const found = await rests?.of([application], [...chains.keys()]);
      return found?.rests.get(application)?.trying === true;
    },
    /** Whether a turn of `application` may start now, on `site`. */
    free: (application: number, site: string | undefined) =>
      placeLeft() && roomFor(application) && besideOn(application, site) === undefined,
  };
};

/** Who is at work and who waits: the line as kept, and what is known of it. */
export function lineEntries(options: LineOptions) {
  const { workspace, changed } = options;
  const known = lineKnown(options);
  const { roomFor, triedBeside, free } = startsOf(options, known);
  const { asked, takesPage, uses, sends, unstarted } = known;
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
    // One the person stopped or moved since joins nothing, also when they did as it was saved.
    else if (!refused && asks.stands?.() !== false) {
      await join(application, asks);
      if (asks.stands?.() === false) await drop(application, false);
    }
  };
  /** Whether the person left alone, since this was asked, what a turn of `application` takes. */
  const aloneSince = (application: number) => {
    const [unused, unsent] = [uses.unusedSince(application), sends.unusedSince(application)];
    // A turn that opens a page of its own stops only for a form the person sent since.
    return () => (takesPage.get(application) === true ? unused() : unsent());
  };
  const joins = lineJoins(workspace, known, {
    entry,
    free,
    joinStanding,
    drop,
    triedBeside,
  });
  return {
    ...known,
    line,
    drop,
    wake,
    roomFor,
    notesPage: notesPage(workspace, known),
    aloneSince,
    joins,
    entry,
    join,
    free,
  };
}
export type Entries = ReturnType<typeof lineEntries>;
