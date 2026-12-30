// How much of a request its card shows, and whether that is all of it. A person cannot judge what
// they cannot see, so Allow once waits until nothing is left out (ARCHITECTURE §3.3).
import type { AskAccess, AskStep, HarnessAsk } from "@applycalm/harness-bridge/asks";
import { createContext } from "react";
import { changedText } from "./approval-changes.ts";
import { LONG, PATH, shownText, type TextLimit } from "./approval-text.ts";

/** A request a yes or a no answers. */
export type Judged = Exclude<HarnessAsk, { kind: "questions" }>;

export interface Room {
  /** For a command, or words. */
  readonly long: TextLimit;
  /** For a path, a site or a name. */
  readonly path: TextLimit;
  /** The files or places a list shows. */
  readonly rows: number;
}

const ROWS = 200;

const grown = ({ head, tail, runs }: TextLimit, times: number): TextLimit => ({
  head: head * times,
  tail,
  runs: runs * times,
});

/** The room after `presses` of Show more. It grows in steps, as a page can draw only so much at once. */
export function roomAt(presses: number): Room {
  const times = 4 ** presses;
  return { long: grown(LONG, times), path: grown(PATH, times), rows: ROWS * times };
}

/** The room the parts of a card have. */
export const ShownRoom = createContext<Room>(roomAt(0));

/** The most characters of a value that stand in the line of its step. */
const IN_LINE = 80;

/** Whether the text a step types has a box of its own under the step, so its lines stay lines. */
export const standsAlone = ({ does, value = "" }: AskStep): boolean =>
  does === "type" && (value.length > IN_LINE || value.includes("\n"));

/** The texts of a step that stand in lines of their own words. */
const linesOf = (step: AskStep) => [
  step.field,
  ...step.about,
  standsAlone(step) ? undefined : step.value,
];

interface Held {
  readonly long: readonly (string | undefined)[];
  readonly paths: readonly (string | undefined)[];
  readonly rows: number;
}

const placesOf = (access: readonly AskAccess[]) =>
  access.map((one) => ("path" in one ? one.path : undefined));

/** Every text and list of `ask` that its card shows. */
function heldBy(ask: Judged): Held {
  if (ask.kind === "server")
    return { long: [ask.message, ask.toolGets, ask.sends], paths: [ask.server, ask.tool], rows: 0 };
  // The address stands in a box of its own, whole, as the person answers for where it leads.
  if (ask.kind === "application")
    return { long: [ask.link], paths: [ask.company, ask.role], rows: 0 };
  // The link to the application shows its names whole.
  if (ask.kind === "message") return { long: [ask.text], paths: [], rows: 0 };
  if (ask.kind === "copy" || ask.kind === "cvBack") return { long: [], paths: [], rows: 0 };
  if (ask.kind === "steps") {
    const { steps } = ask;
    const long = steps.map((step) => (standsAlone(step) ? step.value : undefined));
    return { long, paths: steps.flatMap(linesOf), rows: steps.length };
  }
  if (ask.kind === "files") {
    const paths = ask.changes.flatMap(({ path, movedTo }) => [path, movedTo]);
    return { long: [changedText(ask.changes), ask.reason], paths, rows: ask.changes.length };
  }
  const places = placesOf(ask.access);
  if (ask.kind === "permissions")
    return { long: [ask.reason], paths: [ask.cwd, ...places], rows: places.length };
  const paths = [ask.site, ask.cwd, ...places];
  return { long: [ask.into, ask.command, ask.reason], paths, rows: places.length };
}

const cut = (limit: TextLimit, oneLine: boolean) => (text: string | undefined) =>
  text !== undefined && shownText(text, limit, oneLine).hidden > 0;

/** Whether a card with `room` leaves out any part of `ask`. */
export function leavesOut(ask: Judged, room: Room): boolean {
  const { long, paths, rows } = heldBy(ask);
  return rows > room.rows || long.some(cut(room.long, false)) || paths.some(cut(room.path, true));
}
