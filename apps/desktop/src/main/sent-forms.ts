// Moves an application to Applied by itself once the form its person sent arrived (PRD, Journey B
// step 9). A form its page does not confirm, or one of a page that is not plainly the
// application's, moves nothing, and its line in the feed offers Mark as applied.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import type { SendEnd, SendWatch } from "@applycalm/browser-engine/send-watch";
import { ApplicationNotFound, AT_WORK, statusOf } from "@applycalm/core/applications";
import { confirmedSite } from "@applycalm/core/runs";
import { appliedByItself, lastMoveOf, noteMaybeSent } from "@applycalm/core/sent-forms";
import type { JobRuns } from "./job-run.ts";
import { type UnderWay, untilOver } from "./under-way.ts";
import type { Workspace } from "./workspace.ts";

export interface SentOptions {
  readonly workspace: Workspace;
  /** The runs, once they are served. */
  readonly runs: () => Pick<JobRuns, "tabUser" | "leaveWork" | "returnToWork"> | undefined;
  readonly changed: (application: number) => void;
  /** Reports a move that could not be kept, as the error log and the page's notice do. */
  readonly failed: (error: unknown) => void;
  /** What a quit waits for beside the turns: here, a form's end being kept. */
  readonly underWay?: UnderWay;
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
 * Whether a page or a frame at `sent` names another posting than the confirmed ones do, as when
 * the person applied for a second job of the same employer in this application's tab.
 */
export function otherPosting(sent: readonly string[], confirmed: readonly string[]): boolean {
  const known = idsIn(confirmed);
  if (known.length === 0) return false;
  return sent.some((address) => {
    const named = idsIn([address]);
    return named.length > 0 && !named.some((id) => known.includes(id));
  });
}

/** Moves `application` to Applied, unless it moved since its last move `since` as the form left. */
async function moves(options: SentOptions, application: number, site: string, since: number) {
  const kept: { noted?: "applied" | "maybeSent" } = {};
  const move = async () => {
    const noted = await options.workspace(appliedByItself(application, site, since));
    if (noted !== undefined) kept.noted = noted;
  };
  await options.runs()?.leaveWork(application, move, () => true);
  // It stays at work, so its tab does too.
  if (kept.noted === "maybeSent") options.runs()?.returnToWork(application);
}

/** Settles how the form of `application` ended, whose last move as it left was `since`. */
async function settle(
  options: SentOptions,
  application: number,
  end: SendEnd,
  since: number | undefined,
): Promise<void> {
  const { workspace } = options;
  if (!AT_WORK.includes(await workspace(statusOf(application)))) return;
  const { sites } = await workspace(confirmedSite(application));
  const onSite = end.from.some((address) => onConfirmedSite(address, sites));
  const arrived = end.outcome === "applied";
  // A form on some other site, with no word that an application arrived, is not worth a line.
  if (!onSite && !arrived) return;
  const own = onSite && !otherPosting([...end.from, ...end.shownAt], sites);
  const stands = since !== undefined && (await workspace(lastMoveOf(application))) === since;
  if (arrived && own && stands) await moves(options, application, end.site, since);
  else await workspace(noteMaybeSent(application, end.site));
  options.changed(application);
}

/** What the tabs tell of each form the person sends, for the application that has the tab. */
export const sentForms = (options: SentOptions): SendWatch => ({
  begins: (tabId) => {
    const application = options.runs()?.tabUser(tabId);
    if (application === undefined) return undefined;
    // Without it no one can tell a status the person chose meanwhile, so the form's line asks.
    const since = options.workspace(lastMoveOf(application)).catch((error: unknown) => {
      options.failed(error);
      return undefined;
    });
    return (end) => {
      const settling = since.then((last) => settle(options, application, end, last));
      void untilOver(options.underWay, settling).catch((error: unknown) => {
        // The person deleted the application meanwhile, so there is none to move or to ask about.
        if (!(error instanceof ApplicationNotFound)) options.failed(error);
      });
    };
  },
});
