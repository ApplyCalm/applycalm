// Whether the tab still goes where the agent's move took it (ARCHITECTURE §4.4), so a site an
// organisation keeps the agent off is stopped for the agent alone. The person can open another page
// in the same tab, or press a link of the page before, while the agent's page loads.
import { personOpensNow } from "./opening.ts";

/** What of a move in the tab this reads, which a test plays. */
interface Going {
  readonly isMainFrame: boolean;
  readonly isSameDocument: boolean;
}

interface MovingTab {
  on(event: "did-start-navigation", heard: (to: Going) => void): unknown;
  on(event: "did-navigate", heard: () => void): unknown;
  off(event: "did-start-navigation", heard: (to: Going) => void): unknown;
  off(event: "did-navigate", heard: () => void): unknown;
}

/** Follows the load that starts in `page` from now, which the agent began. */
export function ownMove(page: MovingTab) {
  let started = false;
  let shown = false;
  let left = false;
  const start = ({ isMainFrame, isSameDocument }: Going) => {
    if (!isMainFrame || isSameDocument) return;
    started = true;
    // Asked at each start, as the page they opened may show with no redirect on its way.
    if (personOpensNow(page)) left = true;
  };
  const shows = () => {
    shown = started;
  };
  page.on("did-start-navigation", start);
  page.on("did-navigate", shows);
  return {
    /** Whether the main frame's next move is the agent's own. Once one is not, none after it is. */
    goesOn: (redirect: boolean): boolean => {
      // Only the page before can go elsewhere by itself while the agent's has not shown.
      if ((!redirect && !shown) || personOpensNow(page)) left = true;
      return !left;
    },
    stop: () => {
      page.off("did-start-navigation", start);
      page.off("did-navigate", shows);
    },
  };
}
