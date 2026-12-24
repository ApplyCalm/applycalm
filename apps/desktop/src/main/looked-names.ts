// The names of the applications an agent looked at (ARCHITECTURE §3.6). A run keeps their ids alone,
// so one the person deleted takes its name with it.
import type { StoredApplication } from "@applycalm/core/applications";
import type { RunEvent } from "@applycalm/core/run-events";
import type { LookedAt } from "../shared/looked-at.ts";

type Stored = Extract<RunEvent, { readonly kind: "lookedAt" }>;
type Shown<Event> = Event extends Stored ? LookedAt : Event;

/** `events` with each look naming its applications as `all` has them now. */
export function withLookedNames(
  events: readonly RunEvent[],
  all: readonly StoredApplication[],
): Shown<RunEvent>[] {
  return events.map((event) => {
    if (event.kind !== "lookedAt") return event;
    const named = event.applications.flatMap((id) => {
      const one = all.find((application) => application.id === id);
      return one === undefined ? [] : [{ id, company: one.company, role: one.roleTitle }];
    });
    return { ...event, named };
  });
}
