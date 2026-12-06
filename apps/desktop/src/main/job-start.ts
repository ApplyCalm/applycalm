// What a job link the person sent starts (ARCHITECTURE §5, step 1): a new application and its
// first turn, or nothing for a restricted site or text that is no link.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { isRestricted } from "@applycalm/browser-engine/guard/restricted";
import { addApplication } from "@applycalm/core/applications";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { type NextTurns, turnThenFit } from "./job-next.ts";

/** What a link the person sent started. A restricted site starts nothing (ARCHITECTURE §5). */
export type StartResult =
  | { readonly kind: "started"; readonly application: number }
  | { readonly kind: "restricted"; readonly site: string }
  | { readonly kind: "notLink" };

/** The link the person sent, as the tab would open it, or why it starts no run. */
export function linkToRun(sent: string): { readonly link: string } | StartResult {
  const address = addressToOpen(sent.trim());
  if (address === undefined) return { kind: "notLink" };
  if (isRestricted(address.hostname))
    return { kind: "restricted", site: address.hostname.replace(/^www\./, "") };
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
