// The traces of the app for a developer's own collector (ARCHITECTURE §9), as T3 Code's trace
// export: each turn of an agent with its calls of ApplyCalm's tools, each request of the page, and
// each check of a posting. With no address nothing is kept. trace-spans.ts says what a step can hold.
import { randomBytes } from "node:crypto";
import type { CallCame, CallDid } from "@applycalm/core/run-calls";
import { type SenderTimes, TIMES, type TraceSender, traceSender } from "./trace-sender.ts";
import {
  type About,
  errorKindOf,
  type Facts,
  type Note,
  type Step,
  type StepName,
  type TurnStep,
} from "./trace-spans.ts";

// The calls without a start of their own that one turn tells of.
const MOST_NOTES = 500;

const newId = (bytes: number): string => randomBytes(bytes).toString("hex");

/** A moment, by the computer's clock and by one that no change of that clock moves. */
export interface Mark {
  readonly wall: number;
  readonly tick: number;
}
const mark = (): Mark => ({ wall: Date.now(), tick: performance.now() });
const since = ({ wall, tick }: Mark) => ({
  startMs: wall,
  endMs: wall + (performance.now() - tick),
});

interface OpenTurn {
  readonly to: TraceSender;
  readonly trace: string;
  readonly id: string;
  readonly notes: Note[];
  notesLeftOut: number;
  calls: number;
}

/** A call the agent made in a turn, with its start where that is known. */
interface TurnCall {
  readonly did: CallDid;
  readonly came: CallCame;
  readonly began?: Mark | undefined;
}

type TurnEnd = Pick<Facts, "outcome" | "error">;

/** The turns at work, by the folder each has to itself, which the calls of its tools name. */
function openTurns() {
  const turns = new Map<string, OpenTurn>();
  return {
    begin: (to: TraceSender, cwd: string, name: TurnStep, provider: Facts["provider"]) => {
      const turn: OpenTurn = {
        to,
        trace: newId(16),
        id: newId(8),
        notes: [],
        notesLeftOut: 0,
        calls: 0,
      };
      const began = mark();
      turns.set(cwd, turn);
      return (end: TurnEnd): void => {
        if (turns.get(cwd) === turn) turns.delete(cwd);
        const { trace, id, notes, notesLeftOut, calls } = turn;
        to.add({
          trace,
          id,
          name,
          notes,
          ...since(began),
          notesLeftOut,
          facts: {
            ...(provider === undefined ? {} : { provider }),
            ...end,
            // A turn whose calls nobody hears, such as an import's, would tell of none.
            ...(calls === 0 ? {} : { calls }),
          },
          failed: end.error !== undefined,
        });
      };
    },
    call: (cwd: string, { did, came, began }: TurnCall): void => {
      const turn = turns.get(cwd);
      if (turn === undefined) return;
      turn.calls += 1;
      const name = `tool.${did}` as const;
      const facts = { outcome: came };
      if (began === undefined) {
        if (turn.notes.length < MOST_NOTES) turn.notes.push({ name, atMs: Date.now(), facts });
        else turn.notesLeftOut += 1;
        return;
      }
      const { trace, id: parent } = turn;
      turn.to.add({
        trace,
        id: newId(8),
        parent,
        name,
        ...since(began),
        facts,
        failed: came === "failed",
      });
    },
    /** Forgets the turns at work, so none of them counts on or tells of its end. */
    drop: (): void => turns.clear(),
  };
}

export function traceKeeper(times: Partial<SenderTimes> = {}) {
  const turns = openTurns();
  let sending: { readonly address: string; readonly sender: TraceSender } | undefined;
  let quitting = false;
  const stop = () => {
    sending?.sender.close();
    sending = undefined;
    turns.drop();
  };
  return {
    mark,
    /** Sends to `address` from now on, and to no other. An empty one keeps and sends nothing. */
    sendTo: (address: string, about: About): void => {
      if (quitting || address === (sending?.address ?? "")) return;
      stop();
      if (address !== "")
        sending = { address, sender: traceSender(address, about, { ...TIMES, ...times }) };
    },
    /** Sends nothing more, whatever still ends or is saved while the app quits. */
    quit: (): void => {
      quitting = true;
      stop();
    },
    /** Begins the turn that works in the folder `cwd`, and gives what ends it, or nothing while off. */
    turn: (cwd: string, name: TurnStep, provider?: Facts["provider"]) =>
      sending === undefined ? undefined : turns.begin(sending.sender, cwd, name, provider),
    /** Tells of a call in the turn that works in `cwd`. */
    call: turns.call,
    /** Does `work`, with a step for how long it took from its start and how it ended. */
    timed: <T>(
      name: StepName,
      by: Facts["by"],
      work: () => Promise<T>,
      outcomeOf?: (value: T) => Facts["outcome"],
    ): Promise<T> => {
      const to = sending?.sender;
      if (to === undefined) return work();
      const began = mark();
      const working = work();
      const ended = (more: Facts) => {
        const step: Step = {
          trace: newId(16),
          id: newId(8),
          name,
          ...since(began),
          facts: { ...(by === undefined ? {} : { by }), ...more },
          failed: more.error !== undefined,
        };
        to.add(step);
      };
      const told = async () => {
        try {
          const value = await working;
          const outcome = outcomeOf?.(value);
          ended(outcome === undefined ? {} : { outcome });
        } catch (error) {
          // The caller gets this error from `working` itself. The trace holds its kind alone.
          ended({ error: errorKindOf(error) });
        }
      };
      void told();
      return working;
    },
  };
}
export type Traces = ReturnType<typeof traceKeeper>;

/** The traces of the whole app. */
export const appTraces = traceKeeper();
