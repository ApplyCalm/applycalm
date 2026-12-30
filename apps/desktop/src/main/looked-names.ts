// The names of the applications an agent looked at, of one it suggested that the person added, and
// of one it wrote to or that wrote to it (ARCHITECTURE §3.6). A run and a message keep their ids
// alone, so one they deleted takes its name with it.
import type { StoredApplication } from "@applycalm/core/applications";
import type { listKin } from "@applycalm/core/forks";
import type { RunEvent } from "@applycalm/core/run-events";
import type { ApprovalAsked, ApprovalEnd } from "../shared/approvals.ts";
import type { LookedApplication, LookedAt } from "../shared/looked-at.ts";
import type { Effect } from "effect";

type Stored<Kind> = Extract<RunEvent, { readonly kind: Kind }>;
type Shown<Event> =
  Event extends Stored<"lookedAt">
    ? LookedAt
    : Event extends Stored<"approval">
      ? ApprovalAsked
      : Event extends Stored<"approvalAnswer">
        ? ApprovalEnd
        : Event;

type Names = ReadonlyMap<number, LookedApplication>;

/** Each application by its job's names. A copy has a name of its own in place of the role. */
export const knownNames = (
  all: readonly StoredApplication[],
  kin: Effect.Success<typeof listKin>,
): Names =>
  new Map(
    all.map(({ id, company, roleTitle }) => {
      const own = kin.get(id);
      const role = (own?.fork === 1 ? own.name : null) ?? roleTitle;
      return [id, { id, company, role }];
    }),
  );

/** `events` with each such application by its name in `names`, where that has one. */
export const withLookedNames = (events: readonly RunEvent[], names: Names): Shown<RunEvent>[] =>
  events.map((event) => {
    if (event.kind === "lookedAt")
      return { ...event, named: event.applications.flatMap((id) => names.get(id) ?? []) };
    if (event.kind !== "approval" && event.kind !== "approvalAnswer") return event;
    const id = event.kind === "approval" ? event.to : event.added;
    const named = id === undefined ? undefined : names.get(id);
    return named === undefined ? event : { ...event, named };
  });

/** `messages` with the application whose agent wrote one by its name in `names`. */
export const withWriters = <Sent extends { readonly by?: number }>(
  messages: readonly Sent[],
  names: Names,
): (Sent & { readonly writer?: LookedApplication })[] =>
  messages.map((message) => {
    const writer = message.by === undefined ? undefined : names.get(message.by);
    return writer === undefined ? message : { ...message, writer };
  });
