// The waiting line as the page shows it: what each entry waits for, and who is at work.
import type { Waiting } from "@applycalm/core/waiting-line";
import type { LineEntry, LineRest, WaitingLine } from "../shared/waiting-line.ts";
import type { LineOptions } from "./job-line.ts";

/** What the line knows of its applications as it is shown (job-line.ts). */
interface Shown {
  readonly line: () => Promise<readonly Pick<Waiting, "application">[]>;
  /** The applications at work. */
  readonly chains: ReadonlyMap<number, unknown>;
  /** Those asked for since the app started. */
  readonly asked: ReadonlyMap<number, unknown>;
}

/** Those of `line` that wait for the usage limit of their agent, among the ones asked for. */
export const restsIn = async (
  rests: LineOptions["rests"],
  asked: Shown["asked"],
  line: readonly Pick<Waiting, "application">[],
): Promise<ReadonlyMap<number, LineRest>> => {
  const waiting = line.map(({ application }) => application).filter((id) => asked.has(id));
  return (await rests?.of(waiting)) ?? new Map<number, LineRest>();
};

/** Whether an entry waits for its turn alone, so it starts once nothing is at work. */
export const startsItself = ({ why, rests }: LineEntry): boolean =>
  why === "turn" && rests === undefined;

/** The line as the page shows it. */
export async function lineShown(
  { kept, rests, quitting }: Pick<LineOptions, "kept" | "rests" | "quitting">,
  { chains, asked, ...entries }: Shown,
): Promise<WaitingLine> {
  const line = await entries.line();
  const resting = await restsIn(rests, asked, line);
  // A delete holds the line for its application, on which nobody works any more.
  const running = [...chains.keys()].filter((application) => !quitting.deleted.has(application));
  const why = (application: number): LineEntry["why"] => {
    if (!asked.has(application)) return "restart";
    return running.length === 0 && !kept.room(application) ? "forms" : "turn";
  };
  const waits = line
    .filter(({ application }) => !chains.has(application))
    .map(({ application }) => {
      const limit = resting.get(application);
      return {
        application: String(application),
        why: why(application),
        room: kept.room(application),
        ...(limit === undefined ? {} : { rests: limit }),
      };
    });
  // Which one to finish matters only to one that finds no room.
  const holders = waits.every(({ room }) => room) ? [] : kept.holders(running);
  return {
    running: running.map(String),
    pages: kept.waiting(running),
    ...(holders.length === 0 ? {} : { holders: holders.map(String) }),
    entries: waits,
  };
}
