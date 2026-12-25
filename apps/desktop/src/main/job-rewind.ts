// The person's "Edit from here" on a message of theirs (docs/T3_FEATURES.md §3). It touches no page
// and starts no turn: the person sends the message changed, and that does what any message does.
import { rewindTo } from "@applycalm/core/message-rewind";
import type { QueuedMessage } from "../shared/job-queued.ts";
import type { JobServices } from "./job-ipc.ts";

type Services = Pick<JobServices, "workspace" | "changed"> & {
  readonly runs: Pick<JobServices["runs"], "working" | "goingOn">;
  readonly held: Pick<JobServices["held"], "open" | "waiting">;
};

/**
 * Keeps the message, and all that was said after it, from every later turn, and gives whether it
 * did. A turn at work or about to start reads the message, and a form that waits for Send it may
 * hold what it asked for, so neither lets it go.
 */
export async function rewound(
  { workspace, changed, runs, held }: Services,
  { application, message, sentAt }: QueuedMessage,
): Promise<boolean> {
  const id = Number(application);
  if (runs.working(id) || runs.goingOn(id)) return false;
  if (held.open(id).length > 0 || held.waiting(id).length > 0) return false;
  const done = await workspace(rewindTo(id, { message, sentAt }));
  if (done) changed(id);
  return done;
}
