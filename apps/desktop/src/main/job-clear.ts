// The person's /clear in an application's message box (docs/T3_FEATURES.md §3). It stops no turn at
// work, which read its task already, and starts none.
import { clearWords } from "@applycalm/core/message-clear";
import type { JobServices } from "./job-ipc.ts";

/** Keeps what was said so far from every later turn, and gives whether anything was. */
export async function clearSaid(
  { workspace, changed }: Pick<JobServices, "workspace" | "changed">,
  application: string,
): Promise<boolean> {
  const id = Number(application);
  const cleared = await workspace(clearWords(id));
  if (cleared) changed(id);
  return cleared;
}
