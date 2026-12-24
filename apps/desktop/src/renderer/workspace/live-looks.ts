// The line that names the applications the agent looked at, from the run's events (ARCHITECTURE §3.6).
import type { LookedApplication, LookedAt } from "../../shared/looked-at.ts";
import type { FeedItem } from "../preview/model.ts";

/** The applications one line names, each once. */
export interface Looks {
  /** Those a list or a search named, and whose answers the agent did not read. */
  readonly found: readonly LookedApplication[];
  /** Those it read, with the person's answers. */
  readonly read: readonly LookedApplication[];
  /** The ids of either that the person no longer has. */
  readonly gone: readonly number[];
  /** Each step in the page asks the person from here until the turn ends. */
  readonly asksSteps: boolean;
  /** How many looks the line tells of. */
  readonly looks: number;
}

/** `first` with those of `more` it lacks, each once. */
const joined = (first: readonly LookedApplication[], more: readonly LookedApplication[]) => [
  ...new Map([...first, ...more].map((one) => [one.id, one])).values(),
];

/** `items` with the look `event`, on the line of the look right before it when there is one. */
export function withLook(items: readonly FeedItem[], event: LookedAt): FeedItem[] {
  const last = items.at(-1);
  const line =
    last?.kind === "lookedAt"
      ? last
      : { at: new Date(event.at), found: [], read: [], gone: [], asksSteps: false, looks: 0 };
  const { how, applications, named } = event;
  const read = how === "read" ? joined(line.read, named) : line.read;
  const found = how === "found" ? joined(line.found, named) : line.found;
  const missing = applications.filter((id) => !named.some((one) => one.id === id));
  const looked: FeedItem = {
    kind: "lookedAt",
    at: line.at,
    read,
    found: found.filter(({ id }) => !read.some((one) => one.id === id)),
    gone: [...new Set([...line.gone, ...missing])],
    asksSteps: line.asksSteps || event.asksSteps === true,
    looks: line.looks + 1,
  };
  return last?.kind === "lookedAt" ? [...items.slice(0, -1), looked] : [...items, looked];
}
