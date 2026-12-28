// Tells the page that a job was started or is free again, wherever that came from: a pasted link, the
// phone, or a deleted application (ARCHITECTURE §6.4). An application changes at each step of its
// agent's work too, which says nothing of whose job it is, so that tells nothing here.
import { jobSaid } from "@applycalm/core/job-standing";
import type { Workspace } from "./workspace.ts";

/** Hears of each change of an application, and calls `tell` when it says another job than before. */
export function jobsTold(workspace: Workspace, tell: () => void) {
  const said = new Map<number, string>();
  return async (application: number): Promise<void> => {
    const now = await workspace(jobSaid(application));
    if (said.get(application) === now) return;
    said.set(application, now);
    tell();
  };
}
