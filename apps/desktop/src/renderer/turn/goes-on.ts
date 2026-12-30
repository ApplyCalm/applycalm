// What the agent goes on with while something waits for the person, for the words of Your turn.
import type { WaitingLine } from "../../shared/waiting-line.ts";
import { atWorkNow } from "../applications/live-record.ts";

type Line = {
  readonly running: WaitingLine["running"];
  readonly entries: readonly Pick<WaitingLine["entries"][number], "why" | "rests">[];
};

/**
 * Whether the agent works, or starts the next one by itself. One that waits for room, for a usage
 * limit or for the person's Continue after a restart does not start now. One that waits for a
 * website has an agent at work there.
 */
export const goesOn = (
  line: Line | undefined,
  workingOn: Parameters<typeof atWorkNow>[1],
): boolean =>
  atWorkNow(line, workingOn) !== undefined ||
  line?.entries.some(({ why, rests }) => why === "turn" && rests === undefined) === true;

/** Whether one in the line waits until the person closes a page. */
export const noRoomIn = (line: Pick<Line, "entries"> | undefined): boolean =>
  line?.entries.some(({ why }) => why === "forms") === true;
