// What the phone shows of the applications that wait for the agent, and of those at work beside
// them: the desktop's renderer/frame/line-rows.ts, for the names a phone hears.
import type { NeedsYou } from "@applycalm/core/phone-link/messages";

export type Line = NonNullable<NeedsYou["line"]>;
type Entry = Line["entries"][number];
type AtWork = NonNullable<NeedsYou["atWork"]>;

/** What a row says that its application waits for. */
export type Says =
  | { readonly kind: "waits" | "waitsForRoom" | "waitsForLimit" | "notStarted" }
  | { readonly kind: "startsAfter"; readonly name: string }
  | { readonly kind: "place"; readonly place: number; readonly total: number };

/** Where a step puts an entry: right before another one, or at the end. */
export interface Step {
  readonly before: string | null;
}

export interface LineRow extends Entry {
  readonly says: Says;
  /** Undefined at that end of the line. */
  readonly up: Step | undefined;
  readonly down: Step | undefined;
  /** What Start now does to the one at work: stops it, by its name if it has one. */
  readonly stops: { readonly name: string | undefined } | undefined;
}

/** Every application of the line that the agent works on now. */
export const atWorkIn = ({ running, alsoRunning = [] }: Line) =>
  running === null ? [] : [running, ...alsoRunning];

/** The one at work, or nothing beside several, as nobody knows which is over first. */
const aloneAtWork = (line: Line) => (atWorkIn(line).length === 1 ? line.running : null);

/** The one at work by its company, or by its role beside another application at the same one. */
function runningName(line: Line, { company }: Entry): string | undefined {
  const running = aloneAtWork(line);
  if (running === null) return undefined;
  if (running.company !== null && running.company !== company) return running.company;
  return running.role ?? undefined;
}

export function lineRows(line: Line): LineRow[] {
  const { entries } = line;
  const stopsOne = aloneAtWork(line) !== null;
  // An entry kept from before a restart starts nothing until the person asks.
  const next = entries.findIndex(({ why, rests }) => why !== "restart" && !rests);
  const says = (entry: Entry, at: number): Says => {
    if (entry.why === "restart") return { kind: "notStarted" };
    if (entry.why === "forms" || !entry.room) return { kind: "waitsForRoom" };
    if (entry.rests !== undefined) return { kind: "waitsForLimit" };
    if (at !== next) return { kind: "place", place: at + 1, total: entries.length };
    const name = runningName(line, entry);
    return name === undefined ? { kind: "waits" } : { kind: "startsAfter", name };
  };
  return entries.map((entry, at) => {
    const above = entries[at - 1];
    const last = at === entries.length - 1;
    return {
      ...entry,
      says: says(entry, at),
      up: above && { before: above.application },
      down: last ? undefined : { before: entries[at + 2]?.application ?? null },
      stops: stopsOne && entry.room ? { name: runningName(line, entry) } : undefined,
    };
  });
}

/** Whether any of the line waits for the person's Continue, as after a restart. */
export const waitsUntilContinue = ({ entries }: Line): boolean =>
  entries.some(({ why }) => why === "restart");

export type Rests = NonNullable<Entry["rests"]>;

/** The usage limits that some of the line wait for, each time once, in the order of the line. */
export function limitsIn({ entries }: Line): Rests[] {
  const found: Rests[] = [];
  for (const { rests, room } of entries)
    if (rests && room && !found.some(({ at, told }) => at === rests.at && told === rests.told))
      found.push(rests);
  return found;
}

/** The applications at work that the line does not name already. */
export const atWorkBeside = (atWork: AtWork | undefined, line: Line | undefined): AtWork =>
  (atWork ?? []).filter(
    ({ application }) => !(line && atWorkIn(line).some((one) => one.application === application)),
  );

/** The application whose menu is `open`, while it stands in the line. Once it left, its menu stays
 * closed, also when it comes back. */
export const stillOpen = ({ entries }: Line, open: string | undefined): string | undefined =>
  entries.find(({ application }) => application === open)?.application;
