// What the person does with a message no turn has read yet (docs/T3_FEATURES.md §3): the store says
// whether it still was queued, so a turn that took it meanwhile keeps what it read. One on its way
// into the turn at work is the agent's already (job-steer.ts).
import { removeMessage } from "@applycalm/core/attachments";
import { editMessage } from "@applycalm/core/messages";
import type { QueuedEdit, QueuedMessage } from "../shared/job-queued.ts";
import type { JobServices } from "./job-ipc.ts";

type Services = Pick<JobServices, "workspace" | "changed"> & {
  readonly runs: Pick<JobServices["runs"], "onItsWay">;
};

/** Changes the words of a queued message, and gives whether it was still queued. */
export async function editQueued(
  { workspace, changed, runs }: Services,
  { application, ...edit }: QueuedEdit,
): Promise<boolean> {
  const id = Number(application);
  if (runs.onItsWay(id, edit.message)) return false;
  const done = await workspace(editMessage(id, edit));
  changed(id);
  return done;
}

/** Takes back a queued message with its files, and gives whether it was still queued. */
export async function removeQueued(
  { workspace, changed, files, runs }: Services & { readonly files: { readonly folder: string } },
  { application, ...of }: QueuedMessage,
): Promise<boolean> {
  const id = Number(application);
  if (runs.onItsWay(id, of.message)) return false;
  try {
    return await workspace(removeMessage(files.folder, id, of));
  } finally {
    changed(id);
  }
}
