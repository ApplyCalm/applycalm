// What the browser's tabs show of an application goes with its delete.
import { ownPage } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { cleanup } from "./turn-ends.ts";

type OwnedPage = Parameters<typeof ownPage>[0];
interface Page extends OwnedPage {
  readonly isDestroyed: () => boolean;
  readonly close: () => void;
}

/**
 * Closes each of `pages` that shows a page of `application`, and has `empties` clear a first tab,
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
      if (page.isDestroyed() || !ownPage(page, application, addresses)) return;
      if (tabOwners.isChild(page.id)) return page.close();
      return empties(page);
    }),
  );
