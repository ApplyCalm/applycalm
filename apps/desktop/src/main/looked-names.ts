// The names of the applications an agent looked at, and of one it suggested that the person added
// (ARCHITECTURE §3.6). A run keeps their ids alone, so one they deleted takes its name with it.
import type { StoredApplication } from "@applycalm/core/applications";
import type { RunEvent } from "@applycalm/core/run-events";
import type { ApprovalEnd } from "../shared/approvals.ts";
import type { LookedApplication, LookedAt } from "../shared/looked-at.ts";

type Stored<Kind> = Extract<RunEvent, { readonly kind: Kind }>;
type Shown<Event> =
  Event extends Stored<"lookedAt">
    ? LookedAt
    : Event extends Stored<"approvalAnswer">
      ? ApprovalEnd
      : Event;

/** `events` with each such application named as `all` has it now. */
export function withLookedNames(
  events: readonly RunEvent[],
  all: readonly StoredApplication[],
): Shown<RunEvent>[] {
  const nameOf = (id: number): LookedApplication[] => {
    const one = all.find((application) => application.id === id);
    return one === undefined ? [] : [{ id, company: one.company, role: one.roleTitle }];
  };
  return events.map((event) => {
    if (event.kind === "lookedAt")
      return { ...event, named: event.applications.flatMap((id) => nameOf(id)) };
    if (event.kind !== "approvalAnswer" || event.added === undefined) return event;
    const [named] = nameOf(event.added);
    return named === undefined ? event : { ...event, named };
  });
}
