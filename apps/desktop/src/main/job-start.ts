// What the person sent starts (ARCHITECTURE §5, step 1): a job link starts a new application and
// its first turn, a company and role start one and the search for its link, and anything else
// starts nothing.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { addApplication } from "@applycalm/core/applications";
import { keepMessage } from "@applycalm/core/messages";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { Effect } from "effect";
import { sentJob } from "../shared/sent-job.ts";
import { type NextTurns, searchThenJob, turnThenFit } from "./job-next.ts";

/** What a link the person sent started (ARCHITECTURE §5). */
export type StartResult =
  | { readonly kind: "started"; readonly application: number }
  | { readonly kind: "notLink" };

/** The link the person sent, as the tab would open it, or why it starts no run. */
export function linkToRun(sent: string): { readonly link: string } | StartResult {
  const address = addressToOpen(sent.trim());
  if (address === undefined) return { kind: "notLink" };
  return { link: address.href };
}

/**
 * Starts the run of the link the person sent: a new application for it, and its first turn, which
 * goes on after the answer. A turn that fails with an error of the app's own rises from there.
 */
export async function startJob(
  next: NextTurns,
  sent: string,
  roleTitle: string | null = null,
): Promise<StartResult> {
  const checked = linkToRun(sent);
  if (!("link" in checked)) return checked;
  const { link } = checked;
  const application = await next.workspace(
    addApplication({
      company: null,
      roleTitle,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  // A new application has no message from the person yet.
  const told = { messages: [], newMessages: [] };
  void turnThenFit(next, { application, link, turn: jobTurn(link, told) });
  return { kind: "started", application };
}

/**
 * Starts what the message box of a new application sent. A link starts its run. Words start an
 * application with no link, kept as its first message, and the search for the job's page.
 */
export async function startSent(next: NextTurns, sent: string): Promise<StartResult> {
  const job = sentJob(sent);
  if (job.kind === "none") return { kind: "notLink" };
  if (job.kind === "link") return startJob(next, job.link);
  const named = { company: null, roleTitle: null, location: null, sourceUrl: null };
  const application = await next.workspace(
    Effect.gen(function* () {
      const id = yield* addApplication({ ...named, status: "in_progress" });
      yield* keepMessage(id, job.words);
      return id;
    }),
  );
  void searchThenJob(next, application);
  return { kind: "started", application };
}
