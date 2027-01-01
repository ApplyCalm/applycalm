// What the browser's tabs show of an application goes with its delete.
import { ownPage } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { cleanup } from "./turn-ends.ts";

type OwnedPage = Parameters<typeof ownPage>[0];
interface Page extends OwnedPage {
  readonly isDestroyed: () => boolean;
  readonly close: () => void;
}

/** Whether the person opened the tab `id` by themselves in `application`, which may have left work. */
const isTheirs = (id: number, application: number): boolean =>
  tabOwners.isOwn(id) && tabOwners.lastOwnerOf(id) === application;

/**
 * Closes each of `pages` that shows a page of `application`, or that the person opened in it, and has `empties` clear a first tab,
 * which stays. One that fails keeps none of the rest open.
 */
export const closePages = <P extends Page>(
  pages: readonly P[],
  application: number,
  addresses: readonly string[],
  empties: (page: P) => Promise<void>,
): Promise<void> =>
  cleanup(
    pages.map((page) => () => {
      if (page.isDestroyed()) return;
      if (!isTheirs(page.id, application) && !ownPage(page, application, addresses)) return;
      if (tabOwners.isChild(page.id)) return page.close();
      return empties(page);
    }),
  );
