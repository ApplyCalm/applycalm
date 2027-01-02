// The waiting line as the page shows it: what each entry waits for, and who is at work.
import type { Waiting } from "@applycalm/core/waiting-line";
import type { LineEntry, LineRest, WaitingLine } from "../shared/waiting-line.ts";
import type { Asks } from "./job-next.ts";
import type { LineOptions } from "./line-entries.ts";
import type { linePlaces } from "./line-places.ts";
import type { Resting } from "./line-rests.ts";

/** What the line knows of its applications as it is shown (job-line.ts). */
interface Shown extends Pick<
  ReturnType<typeof linePlaces>,
  "chains" | "placeLeft" | "besideOn" | "sitesOf"
> {
  readonly line: () => Promise<readonly Pick<Waiting, "application">[]>;
  /** Those asked for since the app started. */
  readonly asked: ReadonlyMap<number, Pick<Asks, "anyway">>;
  readonly roomFor: (application: number) => boolean;
}

/** What the usage limits say of those of `line` that were asked for. */
export const restsIn = async (
  { rests }: Pick<LineOptions, "rests">,
  { asked, chains }: Pick<Shown, "asked" | "chains">,
  line: readonly Pick<Waiting, "application">[],
): Promise<Resting> => {
  const waiting = line.map(({ application }) => application).filter((id) => asked.has(id));
  return (await rests?.of(waiting, [...chains.keys()])) ?? { rests: new Map(), tries: [] };
};

/**
 * What an entry asked for with `asks` waits for of `rest`: no reset once the person started it all the
 * same, but a sign-in still, as nothing starts without one.
 */
export const stillRests = (
  rest: LineRest | undefined,
  asks: Pick<Asks, "anyway"> | undefined,
): LineRest | undefined =>
  rest !== undefined && asks?.anyway === true && !("signedOut" in rest) ? undefined : rest;

/** Whether an entry waits for its turn alone, so it starts once a place is free. */
export const startsItself = ({ why, rests }: LineEntry): boolean =>
  why === "turn" && rests === undefined;

export async function lineShown(
  { kept, rests, quitting }: Pick<LineOptions, "kept" | "rests" | "quitting">,
  known: Shown,
): Promise<WaitingLine> {
  const { chains, asked } = known;
  const line = await known.line();
  const { rests: resting } = await restsIn({ rests }, known, line);
  const sites = await known.sitesOf(line.map(({ application }) => application));
  // A delete holds a place for its application, on which nobody works any more.
  const running = [...chains.keys()].filter((application) => !quitting.deleted.has(application));
  const besideOn = (application: number) => known.besideOn(application, sites.get(application));
  const why = (application: number): Pick<LineEntry, "why" | "beside"> => {
    if (!asked.has(application)) return { why: "restart" };
    if (known.placeLeft() && !known.roomFor(application)) return { why: "forms" };
    // Others may pass it once a place is free, so its website is what it waits for.
    const beside = besideOn(application);
    return beside === undefined ? { why: "turn" } : { why: "site", beside: String(beside) };
  };
  const waits = line
    .filter(({ application }) => !chains.has(application))
    .map(({ application }) => {
      const rest = stillRests(resting.get(application), asked.get(application));
      return {
        application: String(application),
        ...why(application),
        room: known.roomFor(application),
        ...(known.placeLeft() && besideOn(application) === undefined
          ? {}
          : { first: true as const }),
        ...(rest === undefined ? {} : { rests: rest }),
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
