// Take control in the browser pane, and the person's moves from its bar (ARCHITECTURE §4.3).
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { FillTurnSchema } from "../shared/job.ts";
import { barMoved, keepPersonsTab } from "./fill-control.ts";
import { refresh, type Runs, tookControl } from "./job-tools.ts";
import { endedByCrash, type Moved, takesTurn } from "./tab-driver.ts";

type Fill = typeof FillTurnSchema.Type;

/** `take` for the fill of the application that is `open`, as no other one's page is on show. */
export const takeOnShow =
  (open: () => number | undefined, take: (fill: Fill) => Promise<void>) =>
  async (fill: Fill): Promise<void> => {
    if (Number(fill.application) === open()) await take(fill);
  };

/** The application whose turn works in the tab `tab`, which the person moved from the bar. */
function movedIn(runs: Runs, tab: number): number | undefined {
  const owner = tabOwners.ownerOf(tab);
  const works = runs.options.kept?.turnIn(tab) ?? owner;
  // Counted though no turn drives the tab yet, so a fill about to start takes no tab after it.
  for (const id of new Set([works, owner])) if (id !== undefined) barMoved(runs, id);
  return works;
}

/** Takes from its agent the tab of the fill that `move` names, or the tab the person moved. */
export async function takeControl(runs: Runs, move: Moved): Promise<void> {
  const id = "tab" in move ? movedIn(runs, move.tab) : Number(move.application);
  const driven = id === undefined ? undefined : runs.driven.get(id);
  if (id === undefined || driven === undefined) return;
  if (!("tab" in move) && driven.turnId !== move.turnId) return;
  if (takesTurn(runs, id, driven.owner, move)) return tookControl(runs, id, driven);
  // Theirs since a form was held: the turn goes on, and what its agent began in the tab stops.
  driven.owner.toPerson();
  if (!endedByCrash(runs, id)) return;
  keepPersonsTab(runs, id);
  refresh(runs.options, id);
}
