// Who drives the tab while the agent fills a form (ARCHITECTURE §4.3). A click or key of the
// person's in the tab gives it to them at once, as Take control and the agent's handoff do, and
// the agent acts on it no more. A change here is the owner's to read line by line (rule 28).
import type { Input, WebContents } from "electron";
import {
  agentDrivesPresses,
  agentMoves,
  agentPresses,
  type Heard,
  type MenuOnly,
  personTakes,
  pressesIn,
  type Seen,
} from "./presses.ts";

/** What an act or a move of the agent's throws once the tab is the person's. */
export class PersonsTab extends Error {
  constructor() {
    super("The tab is the person's now.");
  }
}

export interface TabOwner {
  /**
   * Only the driver knows when it sends input. Keep form posts held throughout the act, even
   * while the person can take control during a wait.
   */
  readonly agentActs: <A>(act: () => Promise<A>) => Promise<A>;
  /** Throws once the tab is the person's, before a step that sends no input, such as opening a page. */
  readonly agentMay: () => void;
  /**
   * Gives the tab to the person, as Take control and the agent's handoff do. An act under way whose
   * page sent a form that is now `held` still ends by itself, and tells of what it filled, unless
   * the person then uses the tab.
   */
  readonly toPerson: (form?: "held") => void;
  /** Aborted once the tab is the person's, so an act that waits for its element changes nothing. */
  readonly taken: AbortSignal;
  /** Whether the tab is the person's: they took it, it was given to them, or the watch stopped. */
  readonly isPersons: () => boolean;
  /** Stops watching the tab, once the turn has ended. */
  readonly stop: () => void;
}

const refuse = () => {
  throw new PersonsTab();
};

/** The owner of a tab the person had before the agent's turn on it began, which watches nothing. */
export const personsFromStart = (): TabOwner => ({
  agentActs: async () => refuse(),
  agentMay: refuse,
  toPerson: () => undefined,
  taken: AbortSignal.abort(),
  isPersons: () => true,
  stop: () => undefined,
});

/**
 * The agent drives `page` from now, and a press the person made before counts for no form. Their
 * first click or key that no act of the agent's sent gives them the tab and calls `onTaken`, once,
 * and counts for no form either; input after the tab is theirs calls nothing. A key that `leaves` the
 * tab with the agent is none of these, as one of the menu's that changes nothing in the page.
 */
export function agentDrives(
  page: WebContents,
  onTaken: () => void,
  leaves: MenuOnly = () => false,
): TabOwner {
  let persons = false;
  const taken = new AbortController();
  const watch = {};
  agentDrivesPresses(page, watch);
  const input = (event: Heard, seen: Seen) => {
    if (agentPresses(page) || !pressesIn(event, seen)) return;
    // A tab theirs since a form was held may still have an act, a load or a read of the agent's.
    if (persons) {
      taken.abort();
      return;
    }
    persons = true;
    taken.abort();
    personTakes(page, watch, seen);
    onTaken();
  };
  const key = (event: Heard, pressed: Input) => {
    if (!leaves(pressed)) input(event, pressed);
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", key);
  const agentMay = () => {
    if (persons) throw new PersonsTab();
  };
  return {
    agentActs: async (act) => {
      agentMay();
      return await agentMoves(page, act);
    },
    agentMay,
    toPerson: (form) => {
      persons = true;
      if (form === undefined) taken.abort();
      personTakes(page, watch);
    },
    taken: taken.signal,
    isPersons: () => persons,
    stop: () => {
      persons = true;
      taken.abort();
      personTakes(page, watch);
      page.off("before-mouse-event", input);
      page.off("before-input-event", key);
    },
  };
}
