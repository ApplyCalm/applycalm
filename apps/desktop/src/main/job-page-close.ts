// The runs' side of the person's close of a browser page (DESIGN.md, the browser pane): not while the
// agent works on its application or a form waits there, and with no turn that starts meanwhile.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ClosePage, PageClosed, PageKept } from "../shared/page-close.ts";
import { barMoved, pageLetGo } from "./fill-control.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

/** The page in the tab, as the browser knows it at each moment. */
export interface OpenPage {
  /** Which page it is, by how many its tab showed. */
  readonly visit: () => number;
  /** Whether a form may be started there. */
  readonly started: () => boolean;
  /** Whether a form the person sent from it has no answer yet, which closing it drops. */
  readonly sending: () => boolean;
  /** The person used it, which takes the page they gave back from the waiting line. */
  readonly used: () => void;
  /** Closes it, and gives whether its tab stays with no page. It fails once `over` aborts. */
  readonly close: (over: AbortSignal) => Promise<boolean>;
}

/** How long a page may take to close. No turn starts meanwhile, and one that hangs never ends. */
export const CLOSE_LIMIT_MS = 5000;

/** Closes `page` within the limit, also when nothing hears that it is over. */
async function closed(page: OpenPage): Promise<boolean> {
  const over = new AbortController();
  const { promise: late, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    const reason = new Error("The page did not close in time");
    over.abort(reason);
    reject(reason);
  }, CLOSE_LIMIT_MS);
  try {
    return await Promise.race([page.close(over.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}

export interface PageClosing {
  /** What keeps `page` in the tab `tab` open now. */
  readonly keepsPage: (tab: number, page: Pick<OpenPage, "sending">) => PageKept | null;
  /** Closes `page` while no turn starts, unless something keeps it or the person has to say yes. */
  readonly closesPage: (close: ClosePage, page: OpenPage) => Promise<PageClosed>;
  /** No page of `application` is left in its tab, so another application may have the tab. */
  readonly pageLetGo: (application: number) => void;
}

type Turns = Pick<Runs, "working" | "driven" | "quitting"> & {
  readonly options: Pick<Runs["options"], "heldForms" | "changed">;
};

/** `freed` hears that a first tab has no page any more, so the next in the line may have its tabs. */
export function pageClosing(runs: Turns, starting: OneAtATime, freed: () => void): PageClosing {
  const { heldForms, changed } = runs.options;
  const keepsPage: PageClosing["keepsPage"] = (tab, { sending }) => {
    const application = tabOwners.ownerOf(tab);
    if (application !== undefined) {
      // The agent works in no tab the person opened.
      if (!tabOwners.isOwn(tab) && activityOf(runs, application).working) return "working";
      if (heldForms(application, tab).size > 0) return "held";
    }
    return sending() ? "sending" : null;
  };
  return {
    keepsPage,
    pageLetGo: (application) => pageLetGo(runs, application),
    closesPage: ({ tab, yesTo }, page) =>
      starting.inTurn(async () => {
        const kept = keepsPage(tab, page);
        if (kept !== null) return kept;
        const visit = page.visit();
        if (yesTo === null && page.started()) return { asks: visit };
        if (yesTo !== null && yesTo !== visit) return "moved";
        const application = tabOwners.ownerOf(tab);
        // A fill works in the first tab, so one asked for before this press takes no tab after it.
        if (application !== undefined && !tabOwners.isChild(tab)) {
          barMoved(runs, application);
          page.used();
        }
        if (await closed(page)) {
          tabOwners.emptied(tab);
          freed();
        }
        if (application !== undefined) changed(application);
        return "closed";
      }),
  };
}
