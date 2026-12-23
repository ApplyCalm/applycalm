// The line of applications that wait for the one the agent works on (T3_FEATURES §2). The next one
// starts once every turn of the running one is over: handed over, asked, done, failed or stopped.
// The agent starts none that waited since before a restart until the person asks.
import { dueTurn } from "@applycalm/core/fit";
import { changeStatus } from "@applycalm/core/runs";
import {
  joinLine,
  leaveLine,
  moveInLine,
  type Waiting,
  waitingLine,
} from "@applycalm/core/waiting-line";
import type { WaitingLine } from "../shared/waiting-line.ts";
import type { Asks, LineUp } from "./job-next.ts";
import type { KeptPages } from "./kept-tabs.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

export interface LineOptions {
  readonly workspace: Workspace;
  readonly kept: Pick<KeptPages, "room">;
  /** Tells the page to read the line again. */
  readonly changed: (application: number) => void;
  readonly failed: (error: unknown) => void;
  readonly quitting: { readonly now: boolean };
  /** Runs the turns an entry is due. One still at work gives way to it. */
  readonly start: (one: Waiting, asks: Asks) => Promise<void>;
}

/** What the person does with the line, each a plain call for any page that shows it. */
export interface LineCalls {
  readonly view: () => Promise<WaitingLine>;
  /** Moves an entry to right before `before`, or to the end when it is null. */
  readonly move: (application: number, before: number | null) => Promise<void>;
  /** Takes an entry out. Its turn stays due. */
  readonly remove: (application: number) => Promise<void>;
  /** Starts an entry ahead of the others, and answers whether a tab was free for it. */
  readonly startNow: (application: number) => Promise<boolean>;
  /** Goes on with the entries that waited as the app closed. */
  readonly goOn: () => Promise<void>;
}

export interface JobLine extends LineCalls {
  readonly up: LineUp;
  /** Whether a request of `application` has to wait now. */
  readonly full: (application: number) => boolean;
  /** Whether `application` waits for its turn, asked for since the app started. */
  readonly waits: (application: number) => boolean;
  /** Its place in the line as kept, or "out" once it left with no turn, whose turn is still due. */
  readonly placeOf: (application: number) => Promise<"waits" | "out" | undefined>;
  /** The person used the page of `application`, so the agent takes it only on their Hand back. */
  readonly used: (application: number) => Promise<void>;
  /** A page may have come free, so the next entry may start. */
  readonly next: () => Promise<void>;
  readonly forget: (application: number) => void;
}

/** Who is at work and who waits: the line as kept, and what this start of the app knows of it. */
function lineEntries({ workspace, kept, changed }: LineOptions) {
  // How many chains of turns of each application are not over yet.
  const chains = new Map<number, number>();
  // What each entry asked for since the app started. An entry of an earlier run of the app has none.
  const asked = new Map<number, Asks>();
  // Those that left the line with no turn, so nothing else says their turn is still due.
  const left = new Set<number>();
  /** The line as kept. An application the person moved, settled or snoozed left it since. */
  const line = async () => {
    const known = [...asked.keys()];
    const entries = await workspace(waitingLine);
    for (const application of known) {
      if (!asked.has(application)) continue;
      if (entries.some((one) => one.application === application)) continue;
      asked.delete(application);
      left.add(application);
    }
    return entries;
  };
  const drop = async (application: number, noted = true) => {
    await workspace(leaveLine(application));
    await workspace(changeStatus(application, "needs_you", ["in_progress"]));
    asked.delete(application);
    if (noted) left.add(application);
    changed(application);
  };
  const join = async (application: number, asks: Asks) => {
    const { front, handedBack, chosen, confirmed } = asks;
    const recipient = confirmed?.recipient;
    await workspace(
      joinLine(application, {
        ...(front === undefined ? {} : { front }),
        ...(handedBack === undefined ? {} : { handedBack }),
        ...(chosen === undefined ? {} : { chosen }),
        ...(typeof recipient === "object" ? { searchModel: recipient.searchModel } : {}),
      }),
    );
    asked.set(application, { ...asked.get(application), ...asks });
    left.delete(application);
    changed(application);
  };
  const free = (application: number) => chains.size === 0 && kept.room(application);
  return {
    chains,
    asked,
    left,
    line,
    drop,
    /** Puts `application` in the line, or answers that its turns may run now. */
    joins: async (application: number, asks: Asks): Promise<boolean> => {
      if (asks.atOnce === true || free(application)) return false;
      const due = await workspace(dueTurn(application));
      if (due === "none" || due === "noCv") return false;
      // One the person stopped or moved since joins nothing.
      if (asks.stands?.() !== false) await join(application, asks);
      return true;
    },
    entry: async (application: number) =>
      (await line()).find((one) => one.application === application),
    /** Whether a turn of `application` may start: no other is at work, and its form has a tab. */
    free,
  };
}
type Entries = ReturnType<typeof lineEntries>;

/** Starts the turns of the entries, one chain of turns at a time. */
function lineTurns(options: LineOptions, entries: Entries) {
  const { kept, changed, quitting } = options;
  const { chains, asked, left } = entries;
  const steps = oneAtATime();
  const enter = (application: number) => {
    asked.delete(application);
    left.delete(application);
    chains.set(application, (chains.get(application) ?? 0) + 1);
  };
  const leave = (application: number) => {
    const others = (chains.get(application) ?? 1) - 1;
    chains.set(application, others);
    if (others > 0) return;
    chains.delete(application);
    void next().catch(options.failed);
  };
  const begin = (one: Waiting) => {
    const { application } = one;
    const asks = asked.get(application) ?? {};
    enter(application);
    const turns = async () => {
      try {
        await options.start(one, asks);
      } finally {
        // A run takes the entry out as it begins. One that never began has nothing to wait for.
        if (!quitting.now && (await entries.entry(application)) !== undefined)
          await entries.drop(application);
        leave(application);
      }
    };
    void turns().catch(options.failed);
  };
  const next = () =>
    steps.inTurn(async () => {
      if (quitting.now || chains.size > 0) return;
      const line = await entries.line();
      const one = line.find(({ application }) => asked.has(application) && kept.room(application));
      if (one !== undefined) begin(one);
      else if (line[0] !== undefined) changed(line[0].application);
    });
  const up: LineUp = async (application, asks, turns) => {
    const waits = async () => {
      if (!chains.has(application) && (await entries.joins(application, asks))) return true;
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
  return { steps, begin, next, up };
}
type Turns = ReturnType<typeof lineTurns>;

/** The line as the page shows it. */
async function lineShown({ kept }: LineOptions, entries: Entries): Promise<WaitingLine> {
  const { chains, asked } = entries;
  const line = await entries.line();
  const running = [...chains.keys()][0];
  const why = (application: number) => {
    if (!asked.has(application)) return "restart";
    return running === undefined && !kept.room(application) ? "forms" : "turn";
  };
  return {
    running: running === undefined ? null : String(running),
    entries: line
      .filter(({ application }) => !chains.has(application))
      .map(({ application }) => ({
        application: String(application),
        why: why(application),
        room: kept.room(application),
      })),
  };
}

function lineCalls(options: LineOptions, entries: Entries, { steps, begin, next }: Turns) {
  const { workspace, kept, changed } = options;
  const { chains, asked } = entries;
  const calls: LineCalls = {
    view: () => lineShown(options, entries),
    move: async (application, before) => {
      await workspace(moveInLine(application, before));
      changed(application);
    },
    remove: (application) =>
      steps.inTurn(async () => {
        if (chains.has(application)) return;
        if ((await entries.entry(application)) !== undefined) await entries.drop(application);
      }),
    startNow: (application) =>
      steps.inTurn(async () => {
        const one = await entries.entry(application);
        if (one === undefined || chains.has(application) || !kept.room(application)) return false;
        begin(one);
        return true;
      }),
    goOn: async () => {
      for (const { application } of await entries.line())
        if (!asked.has(application) && !chains.has(application)) asked.set(application, {});
      await next();
    },
  };
  return calls;
}

export function jobLine(options: LineOptions): JobLine {
  const entries = lineEntries(options);
  const { chains, asked, left } = entries;
  const turns = lineTurns(options, entries);
  return {
    ...lineCalls(options, entries, turns),
    up: turns.up,
    next: turns.next,
    full: (application) => !chains.has(application) && !entries.free(application),
    waits: (application) => asked.has(application),
    placeOf: async (application) => {
      if (chains.has(application)) return undefined;
      if ((await entries.entry(application)) !== undefined) return "waits";
      return left.has(application) ? "out" : undefined;
    },
    used: async (application) => {
      // Asked at every press in a page, and few are of one that waits.
      if (!asked.has(application) || chains.has(application)) return;
      await turns.steps.inTurn(async () => {
        if (chains.has(application)) return;
        const one = await entries.entry(application);
        if (one === undefined) return;
        if (!one.handedBack && (await options.workspace(dueTurn(application))) !== "fill") return;
        // The browser's bar offers Hand back for it.
        await entries.drop(application, false);
      });
    },
    forget: (application) => {
      asked.delete(application);
      left.delete(application);
    },
  };
}
