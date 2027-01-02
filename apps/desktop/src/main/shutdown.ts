// Linux lets a program ask for a few seconds before a shutdown or a restart. One that does not ask
// is ended at once with all it started, so a turn of the agent would be cut off as it is saved.
import { Predicate } from "effect";

interface Holds {
  readonly preventDefault: () => void;
}

// Electron hands the event on, and its types leave it out.
const canHold = (event: unknown): event is Holds =>
  Predicate.hasProperty(event, "preventDefault") && typeof event.preventDefault === "function";

/** Has Linux wait for the app, up to five seconds, until its quit has ended it. */
export function holdsShutdown(event: unknown, platform: NodeJS.Platform): void {
  if (platform !== "linux") return;
  if (!canHold(event)) throw new TypeError("Electron told of a shutdown that nothing can hold");
  event.preventDefault();
}
