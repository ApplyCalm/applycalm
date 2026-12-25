// The start of an application from a link that the person sent from a phone (ARCHITECTURE §8). It is
// the start of the desktop's own page less what that page picks: a job search and an agent.
import { applicationOf } from "@applycalm/core/applications";
import type { LinkStarted } from "@applycalm/core/phone-link/applications";
import { Schema } from "effect";
import { SentLinkSchema } from "../shared/job.ts";
import { type Asker, checkStill, queueOf } from "./asker.ts";
import type { JobRuns } from "./job-run.ts";
import { linkToRun } from "./job-start.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

export const LinkSent = Schema.Struct({ sent: SentLinkSchema });

/**
 * Starts the application of a link, or names the one it has. One link at a time, so a second press
 * finds what the first one started.
 */
export function phoneStarts({
  workspace,
  start,
}: Pick<JobRuns, "start"> & { readonly workspace: Workspace }) {
  const starting = oneAtATime();
  return ({ sent }: typeof LinkSent.Type, asker: Asker): Promise<LinkStarted> =>
    queueOf(starting, asker).inTurn(async () => {
      const checked = linkToRun(sent);
      if (!("link" in checked)) return { kind: "notLink" };
      const has = await workspace(applicationOf(checked.link));
      if (has !== undefined) return { kind: "already", application: String(has) };
      checkStill(asker);
      const by = { phone: asker.phone, allowed: asker.still };
      const started = await start(checked.link, { by });
      return started.kind === "started"
        ? { kind: "started", application: String(started.application) }
        : started;
    });
}
