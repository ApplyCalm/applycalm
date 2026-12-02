// Who drives the tab while the agent fills a form (ARCHITECTURE §4.3). A click or key of the
// person's in the tab gives it to them at once, as Take control and the agent's handoff do, and
// the agent acts on it no more. A change here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";

/** The words an act of the agent's is refused with once the tab is the person's. */
const PERSONS = "The tab is the person's now.";

export interface TabOwner {
  /**
   * Runs one of the agent's acts. Input in the tab while it runs is the act's own: Playwright's
   * clicks reach the tab as mouse events. Throws, and runs nothing, once the tab is the person's.
   */
  readonly agentActs: <A>(act: () => Promise<A>) => Promise<A>;
  /** Throws once the tab is the person's, before a step that sends no input, such as opening a page. */
  readonly agentMay: () => void;
  /** Gives the tab to the person, as Take control and the agent's handoff do. */
  readonly toPerson: () => void;
  /** Stops watching the tab, once the turn has ended. */
  readonly stop: () => void;
}

// A pressed button or key is the person's. Moving the pointer, or the wheel to read, is not.
const takes = (type: string) => type === "mouseDown" || type === "keyDown";

/**
 * The agent drives `page` from now. The person's first click or key outside the agent's acts gives
 * them the tab and calls `onTaken`, once; input after the tab is theirs calls nothing.
 */
export function agentDrives(page: WebContents, onTaken: () => void): TabOwner {
  let persons = false;
  let acting = 0;
  const input = (_event: unknown, seen: { readonly type: string }) => {
    if (persons || acting > 0 || !takes(seen.type)) return;
    persons = true;
    onTaken();
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", input);
  const agentMay = () => {
    if (persons) throw new Error(PERSONS);
  };
  return {
    agentActs: async (act) => {
      agentMay();
      acting += 1;
      try {
        return await act();
      } finally {
        acting -= 1;
      }
    },
    agentMay,
    toPerson: () => {
      persons = true;
    },
    stop: () => {
      persons = true;
      page.off("before-mouse-event", input);
      page.off("before-input-event", input);
    },
  };
}
