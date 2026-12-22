// Moves an application to Applied by itself once the form its person sent arrived (PRD, Journey B
// step 9). A form its page does not confirm, or one of a page that is not plainly the
// application's, moves nothing, and its line in the feed offers Mark as applied.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import type { SendEnd, SendWatch } from "@applycalm/browser-engine/send-watch";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { confirmedSite } from "@applycalm/core/runs";
import { appliedByItself, noteMaybeSent } from "@applycalm/core/sent-forms";
import type { JobRuns } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

export interface SentOptions {
  readonly workspace: Workspace;
  /** The runs, once they are served. */
  readonly runs: () => Pick<JobRuns, "tabUser" | "leaveWork"> | undefined;
  readonly changed: (application: number) => void;
  /** Reports a move that could not be kept, as the error log and the page's notice do. */
  readonly failed: (error: unknown) => void;
}

// A posting's own number, or its long id, in the address of its pages.
const POSTING_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{5,}/g;
const idsIn = (addresses: readonly string[]): readonly string[] =>
  addresses.flatMap((address) => {
    const url = URL.parse(address);
    return url === null
      ? []
      : [...`${url.pathname}${url.search}`.toLowerCase().matchAll(POSTING_ID)].map(([id]) => id);
  });

/**
 * Whether the pages at `sent` name another posting than the confirmed ones do, as when the person
 * applied for a second job of the same employer in this application's tab.
 */
export function otherPosting(sent: readonly string[], confirmed: readonly string[]): boolean {
  const known = idsIn(confirmed);
  const named = idsIn(sent);
  return known.length > 0 && named.length > 0 && !named.some((id) => known.includes(id));
}

async function settle(options: SentOptions, application: number, end: SendEnd): Promise<void> {
  const { workspace } = options;
  if (!AT_WORK.includes(await workspace(statusOf(application)))) return;
  const { sites } = await workspace(confirmedSite(application));
  const onSite = end.from.some((address) => onConfirmedSite(address, sites));
  const arrived = end.outcome === "applied";
  // A form on some other site, with no word that an application arrived, is not worth a line.
  if (!onSite && !arrived) return;
  if (arrived && onSite && !otherPosting(end.from, sites))
    await options.runs()?.leaveWork(
      application,
      () => workspace(appliedByItself(application, end.site)),
      () => true,
    );
  else await workspace(noteMaybeSent(application, end.site));
  options.changed(application);
}

/** What the tabs tell of each form the person sends, for the application that has the tab. */
export const sentForms = (options: SentOptions): SendWatch => ({
  begins: (tabId) => {
    const application = options.runs()?.tabUser(tabId);
    if (application === undefined) return undefined;
    return (end) => {
      settle(options, application, end).catch(options.failed);
    };
  },
});
