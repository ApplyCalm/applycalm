// Moves an application to Applied by itself once the form its person sent arrived (PRD, Journey B
// step 9). A form its page does not confirm, or one of a page that is not plainly the
// application's, moves nothing, and its line in the feed offers Mark as applied.
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import type { SendEnd, SendWatch } from "@applycalm/browser-engine/send-watch";
import { type Asked, tabOwners } from "@applycalm/browser-engine/tab-owners";
import { ApplicationNotFound, AT_WORK, statusOf } from "@applycalm/core/applications";
import { noteNotApplication } from "@applycalm/core/held-forms";
import { confirmedSite, runsOf } from "@applycalm/core/runs";
import { appliedByItself, lastMoveOf, noteMaybeSent, wordOnPage } from "@applycalm/core/sent-forms";
import type { Settings } from "../shared/settings.ts";
import { movesReminded } from "./follow-up-watch.ts";
import type { JobRuns } from "./job-run.ts";
import { type UnderWay, untilOver } from "./under-way.ts";
import type { Workspace } from "./workspace.ts";

export interface SentOptions {
  readonly workspace: Workspace;
  /** The person's settings, which say when a sent application's reminder comes. */
  readonly settings: () => Settings;
  /** The runs, once they are served. */
  readonly runs: () => Pick<JobRuns, "tabUser" | "leaveWork" | "moves"> | undefined;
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

/** An application whose form arrived on `site`. */
interface Arrived {
  readonly application: number;
  readonly site: string;
  /** Its last move kept as the form left. */
  readonly since: number;
  /** Whether the person asked for no other move since, also for one still waiting to be kept. */
  readonly latest: () => boolean;
}

/**
 * Moves an application to Applied. A status the person chose since its form left stands, with the
 * work they go on with, and the line asks.
 */
async function moves(options: SentOptions, { application, site, since, latest }: Arrived) {
  const { workspace } = options;
  const move = async () => {
    const noted = await workspace(
      movesReminded(options.settings(), application, (day) =>
        appliedByItself(application, site, since, day),
      ),
    );
    return noted === "applied" ? noted : "stays";
  };
  const kept = await options.runs()?.leaveWork(application, move, latest);
  if (kept !== true) await workspace(noteMaybeSent(application, site));
}

/**
 * The addresses whose site is `application`'s for a form the person sent, and whether they said
 * of the page they `asked` to see that it is not the employer's.
 */
async function sitesFor(workspace: Workspace, application: number, asked: Asked | undefined) {
  const { sites } = await workspace(confirmedSite(application));
  if (asked === undefined) return { sites, refused: false };
  const word = wordOnPage(await workspace(runsOf(application)), asked.address);
  // Their own press sends a form there, so that page needs no yes on the card to be theirs.
  return {
    sites: word === "theirs" ? [...sites, asked.address] : sites,
    refused: word === "refused",
  };
}

/** Settles how the form of `application` ended. Its last move kept as it left may be unknown. */
async function settle(
  options: SentOptions,
  end: SendEnd,
  left: Pick<Arrived, "application" | "latest"> & {
    readonly since: number | undefined;
    /** The page of the site card the form left from, when the person opened it there. */
    readonly asked: Asked | undefined;
  },
): Promise<void> {
  const { workspace } = options;
  const { application, latest, since, asked } = left;
  const status = await workspace(statusOf(application));
  const atWork = AT_WORK.includes(status);
  // One archived meanwhile moves nowhere, but the others for its job still tell that it may have gone.
  if (!atWork && status !== "archived") return;
  const { sites, refused } = await sitesFor(workspace, application, asked);
  const onSite = end.from.some((address) => onConfirmedSite(address, sites));
  const arrived = end.outcome === "applied";
  // A step the person went on from, or a form on some other site with no word that an application
  // arrived, is not worth a line, and no other application for the job counts it (fork-hold.ts).
  if (end.outcome === "step" || (!onSite && !arrived)) {
    if (end.held.length === 0) return;
    await workspace(noteNotApplication(application, end.held));
    return options.changed(application);
  }
  const own = onSite && !refused && !otherPosting([...end.from, ...end.shownAt], sites);
  const stands = since !== undefined && (await workspace(lastMoveOf(application))) === since;
  if (atWork && arrived && own && stands)
    await moves(options, { application, site: end.site, since, latest });
  else await workspace(noteMaybeSent(application, end.site));
  options.changed(application);
}

/** What the tabs tell of each form the person sends, for the application that has the tab. */
export const sentForms = (options: SentOptions): SendWatch => ({
  begins: (tabId) => {
    const runs = options.runs();
    const page = tabOwners.askedOn(tabId);
    const application = runs?.tabUser(tabId) ?? page?.application;
    if (runs === undefined || application === undefined) return undefined;
    const asked = runs.moves.get(application);
    const latest = () => runs.moves.get(application) === asked;
    // Without it no one can tell a status the person chose meanwhile, so the form's line asks.
    const since = options.workspace(lastMoveOf(application)).catch((error: unknown) => {
      options.failed(error);
      return undefined;
    });
    // The tab may be another application's by now.
    const own = page?.application === application ? page : undefined;
    const tell = (end: SendEnd) => {
      const settling = since.then((last) =>
        settle(options, end, { application, latest, since: last, asked: own }),
      );
      return untilOver(options.underWay, settling).catch((error: unknown) => {
        // The person deleted the application meanwhile, so there is none to move or to ask about.
        if (!(error instanceof ApplicationNotFound)) options.failed(error);
      });
    };
    return { application, tell };
  },
});
