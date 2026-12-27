// The runs' side of the person's close of a page in a first tab, which stays (DESIGN.md, the browser
// pane): not while the agent works or a form waits there, and with no turn that starts meanwhile.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ClosePage, PageClosed, PageKept } from "../shared/page-close.ts";
import { barMoved, pageLetGo } from "./fill-control.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

interface Closing extends ClosePage {
  /** Whether a form the person sent from the page has no answer yet, which closing it drops. */
  readonly sending: () => boolean;
  readonly close: () => Promise<void>;
}

export interface PageClosing {
  /** What keeps the page of the first tab `tab` open now. */
  readonly keepsPage: (tab: number) => PageKept | null;
  /** Runs `close` while no turn starts, unless something keeps the page or it asks first. */
  readonly closesPage: (closing: Closing) => Promise<PageClosed>;
}

type Turns = Pick<Runs, "working" | "driven" | "quitting"> & {
  readonly options: Pick<Runs["options"], "heldForms" | "changed">;
};

export function pageClosing(runs: Turns, starting: OneAtATime): PageClosing {
  const { heldForms, changed } = runs.options;
  const keepsPage: PageClosing["keepsPage"] = (tab) => {
    const application = tabOwners.ownerOf(tab);
    if (application === undefined) return null;
    if (activityOf(runs, application).working) return "working";
    return heldForms(application, tab).size > 0 ? "held" : null;
  };
  return {
    keepsPage,
    closesPage: ({ tab, sure, sending, close }) =>
      starting.inTurn(async () => {
        const kept = keepsPage(tab) ?? (sending() ? "sending" : null);
        if (kept !== null) return kept;
        if (!sure && tabOwners.startedIn(tab)) return "asks";
        const application = tabOwners.ownerOf(tab);
        // A fill asked for before this one press takes no tab after it.
        if (application !== undefined) barMoved(runs, application);
        await close();
        tabOwners.emptied(tab);
        if (application === undefined) return "closed";
        // The person may have typed in a tab the page opened, so that one keeps its place.
        if (tabOwners.tabsOfOwner(application).size <= 1) pageLetGo(runs, application);
        changed(application);
        return "closed";
      }),
  };
}
