// The names of the applications an agent looked at, of one it suggested that the person added, and
// of one it wrote to or that wrote to it (ARCHITECTURE §3.6). A run and a message keep their ids
// alone, so one they deleted takes its name with it.
import type { StoredApplication } from "@applycalm/core/applications";
import type { RunEvent } from "@applycalm/core/run-events";
import type { ApprovalAsked, ApprovalEnd } from "../shared/approvals.ts";
import type { LookedApplication, LookedAt } from "../shared/looked-at.ts";

type Stored<Kind> = Extract<RunEvent, { readonly kind: Kind }>;
type Shown<Event> =
  Event extends Stored<"lookedAt">
    ? LookedAt
    : Event extends Stored<"approval">
      ? ApprovalAsked
      : Event extends Stored<"approvalAnswer">
        ? ApprovalEnd
        : Event;

/** The application `id` as `all` has it now, or none. */
function nameOf(all: readonly StoredApplication[], id: number | undefined): LookedApplication[] {
  const one = all.find((application) => application.id === id);
  return one === undefined ? [] : [{ id: one.id, company: one.company, role: one.roleTitle }];
}

/** `events` with each such application named as `all` has it now. */
export const withLookedNames = (
  events: readonly RunEvent[],
  all: readonly StoredApplication[],
): Shown<RunEvent>[] =>
  events.map((event) => {
    if (event.kind === "lookedAt")
      return { ...event, named: event.applications.flatMap((id) => nameOf(all, id)) };
    if (event.kind !== "approval" && event.kind !== "approvalAnswer") return event;
    const [named] = nameOf(all, event.kind === "approval" ? event.to : event.added);
    return named === undefined ? event : { ...event, named };
  });

/** `messages` with the application whose agent wrote one named as `all` has it now. */
export const withWriters = <Sent extends { readonly by?: number }>(
  messages: readonly Sent[],
  all: readonly StoredApplication[],
): (Sent & { readonly writer?: LookedApplication })[] =>
  messages.map((message) => {
    const [writer] = nameOf(all, message.by);
    return writer === undefined ? message : { ...message, writer };
  });
