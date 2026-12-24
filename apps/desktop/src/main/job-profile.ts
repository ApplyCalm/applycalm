// The runs' side of a change of an application's browser profile (ARCHITECTURE §4.1): its tabs pass
// to no other while a turn works or a form waits, and no turn starts meanwhile.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ProfileGiven } from "../shared/profile-calls.ts";
import { forgetTab } from "./job-cleanup.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

export interface TabsGivenUp {
  /** Runs `step` while no turn starts. */
  readonly betweenTurns: OneAtATime["inTurn"];
  /**
   * Runs `move` while no turn starts, unless a turn of `application` is at work or a form of it
   * waits for Send it. `givesUp` takes its tabs from it.
   */
  readonly movesTabs: (
    application: number | undefined,
    move: (givesUp: () => void) => Promise<void>,
  ) => Promise<ProfileGiven>;
}

type Turns = Pick<Runs, "working" | "driven" | "readers"> & {
  readonly options: Pick<Runs["options"], "heldForms">;
};

export const tabsGivenUp = (runs: Turns, starting: OneAtATime): TabsGivenUp => ({
  betweenTurns: starting.inTurn,
  movesTabs: (application, move) =>
    starting.inTurn(async () => {
      if (application === undefined) {
        await move(() => undefined);
        return "given";
      }
      if (activityOf(runs, application).working) return "working";
      if (runs.options.heldForms(application).size > 0) return "held";
      await move(() => {
        forgetTab(runs.readers, application);
        tabOwners.forgetOwner(application);
      });
      return "given";
    }),
});
