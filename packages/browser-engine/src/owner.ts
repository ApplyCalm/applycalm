// Who drives the tab while the agent fills a form (ARCHITECTURE §4.3). A click or key of the
// person's in the tab gives it to them at once, as Take control and the agent's handoff do, and
// the agent acts on it no more. A change here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";
import { agentActsOn, agentDrivesPresses, asAgent, personTakes, presses } from "./presses.ts";

/** What an act or a move of the agent's throws once the tab is the person's. */
export class PersonsTab extends Error {
  constructor() {
    super("The tab is the person's now.");
  }
}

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
  /** Whether the tab is the person's: they took it, it was given to them, or the watch stopped. */
  readonly isPersons: () => boolean;
  /** Stops watching the tab, once the turn has ended. */
  readonly stop: () => void;
}

/**
 * The agent drives `page` from now, and a press the person made before counts for no form. Their
 * first click or key outside the agent's acts gives them the tab and calls `onTaken`, once, and
 * counts for no form either; input after the tab is theirs calls nothing.
 */
export function agentDrives(page: WebContents, onTaken: () => void): TabOwner {
  let persons = false;
  const watch = {};
  agentDrivesPresses(page, watch);
  const input = (_event: unknown, seen: { readonly type: string }) => {
    if (persons || agentActsOn(page) || !presses(seen.type)) return;
    persons = true;
    personTakes(page, watch, seen);
    onTaken();
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", input);
  const agentMay = () => {
    if (persons) throw new PersonsTab();
  };
  return {
    agentActs: async (act) => {
      agentMay();
      return await asAgent(page, act);
    },
    agentMay,
    toPerson: () => {
      persons = true;
      personTakes(page, watch);
    },
    isPersons: () => persons,
    stop: () => {
      persons = true;
      personTakes(page, watch);
      page.off("before-mouse-event", input);
      page.off("before-input-event", input);
    },
  };
}
