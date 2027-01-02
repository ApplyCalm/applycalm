// What the phone shows of the applications that wait for the agent, and of those at work beside
// them: the desktop's renderer/frame/line-rows.ts, for the names a phone hears.
import { atWorkIn } from "../phone-link/lock-screen.ts";
import type { NeedsYou } from "../phone-link/messages.ts";

export type Line = NonNullable<NeedsYou["line"]>;
type Entry = Line["entries"][number];
type AtWork = NonNullable<NeedsYou["atWork"]>;

/** What a row says that its application waits for. */
export type Says =
  | {
      readonly kind:
        | "waits"
        | "next"
        | "waitsForRoom"
        | "waitsForLimit"
        | "waitsForSignIn"
        | "notStarted";
    }
  | { readonly kind: "startsAfter"; readonly name: string }
  | { readonly kind: "waitsForSite"; readonly name: string | undefined }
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
  /**
   * What a press starts it with: at once, or first in the line. One whose website is in use only
   * goes to the front, as others pass it there. None where neither helps.
   */
  readonly starts: "now" | "next" | "front" | undefined;
}

/** The one at work, or nothing beside several, as nobody knows which is over first. */
const aloneAtWork = (line: Line) => (atWorkIn(line).length === 1 ? line.running : null);

/** One at work by its company, or by its role beside another application at the same one. */
function runningName(running: Line["running"], { company }: Entry): string | undefined {
  if (running === null) return undefined;
  if (running.company !== null && running.company !== company) return running.company;
  return running.role ?? undefined;
}

/**
 * What a press on the entry `at` its place starts it with. The first in the line stays there, so a
 * press on it does something only where it does not start by itself.
 */
function startOf(
  { why, room, first, site, rests, signedOut }: Entry,
  at: number,
  { running, sideBySide }: Line,
): LineRow["starts"] {
  // A computer from before would stop the one at work for it.
  if (!room || (running !== null && sideBySide === undefined)) return undefined;
  // A start with nobody signed in only ends there, and takes it out of the line for good.
  if (signedOut) return undefined;
  if (first === undefined) return "now";
  if (at === 0 && why !== "restart" && !rests) return undefined;
  return site === undefined ? "next" : "front";
}

export function lineRows(line: Line): LineRow[] {
  const { entries } = line;
  // An entry kept from before a restart starts nothing until the person asks, and one whose website
  // is in use lets the others pass.
  const next = entries.findIndex(
    ({ why, rests, signedOut, site }) =>
      why !== "restart" && !rests && !signedOut && site === undefined,
  );
  const says = (entry: Entry, at: number): Says => {
    if (entry.why === "restart") return { kind: "notStarted" };
    if (entry.why === "forms" || !entry.room) return { kind: "waitsForRoom" };
    if (entry.signedOut === true) return { kind: "waitsForSignIn" };
    if (entry.rests !== undefined) return { kind: "waitsForLimit" };
    if (entry.site !== undefined)
      return { kind: "waitsForSite", name: runningName(entry.site, entry) };
    if (at !== next) return { kind: "place", place: at + 1, total: entries.length };
    const name = runningName(aloneAtWork(line), entry);
    if (name !== undefined) return { kind: "startsAfter", name };
    return { kind: line.running === null ? "waits" : "next" };
  };
  return entries.map((entry, at) => {
    const above = entries[at - 1];
    const last = at === entries.length - 1;
    return {
      ...entry,
      says: says(entry, at),
      up: above && { before: above.application },
      down: last ? undefined : { before: entries[at + 2]?.application ?? null },
      starts: startOf(entry, at, line),
    };
  });
}

/** Whether any of the line waits for the person's Continue, as after a restart. */
export const waitsUntilContinue = ({ entries }: Line): boolean =>
  entries.some(({ why }) => why === "restart");

export type Rests = NonNullable<Entry["rests"]>;

const sameRest = (one: Rests, other: Rests) =>
  one.at === other.at && one.told === other.told && one.trying === other.trying;

/** The usage limits that some of the line wait for, each time once, in the order of the line. */
export function limitsIn({ entries }: Line): Rests[] {
  const found: Rests[] = [];
  for (const { rests, room } of entries)
    if (rests && room && !found.some((one) => sameRest(one, rests))) found.push(rests);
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
