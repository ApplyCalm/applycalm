// The set of tabs the plus opens its tab in: the open application's, whose first page can still be
// that of the application that had the set before.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { OneAtATime } from "./one-at-a-time.ts";

/** What the plus asks of the turns. */
export interface NewTabOptions {
  /** Whether a turn of the application works, or was asked for and waits. */
  readonly goesOn: (application: number) => boolean;
  /** Runs a step while no turn starts. */
  readonly betweenTurns: OneAtATime["inTurn"];
}

interface Tabs<T> extends NewTabOptions {
  readonly persons: () => T;
  /** The tabs on show. */
  readonly now: () => T | undefined;
  /** The application open in the window. */
  readonly open: () => number | undefined;
  readonly follow: () => void;
  /** Closes the first page of `tab`, which stays, empty. */
  readonly empties: (tab: T) => Promise<void>;
}

/**
 * The tabs for the person's new one, on show, or nothing while the pane can show none. A page of the
 * application before makes way, unless a turn is about to open its own there, or the person went to
 * another application while a turn started.
 */
export async function tabsForNew<T extends { readonly page: { readonly id: number } }>({
  persons,
  now,
  open,
  follow,
  goesOn,
  betweenTurns,
  empties,
}: Tabs<T>): Promise<T | undefined> {
  const application = open();
  const tab = persons();
  if (tab === now()) return tab;
  await betweenTurns(async () => {
    if (open() !== application || tab === now()) return;
    if (tabOwners.ownerOf(tab.page.id) !== application) return;
    if (application !== undefined && goesOn(application)) return;
    await empties(tab);
    tabOwners.emptied(tab.page.id);
    follow();
  });
  return open() === application && tab === now() ? tab : undefined;
}
