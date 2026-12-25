// The runs' side of a change of an application's browser profile (ARCHITECTURE §4.1): its tabs pass
// to no other while a turn works or a form waits, and no turn starts meanwhile.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { ProfileGiven, ProfileKept } from "../shared/profile-calls.ts";
import { forgetTab } from "./job-cleanup.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

/** Takes the tabs from their application, unless something keeps them, as a form still `sending`. */
export type GivesUp = (sending: () => boolean) => ProfileKept | null;

/** The tabs a change of profile closes. */
interface Leaving {
  /** Whether a form the person sent from one of them has no answer yet, which closing it drops. */
  readonly sending: () => boolean;
  /**
   * Moves their pages, or says what kept them. `givesUp` runs right before the tabs close: it asks
   * again what keeps them, as a form may have left since, and takes them from the application.
   */
  readonly move: (givesUp: GivesUp) => Promise<ProfileGiven>;
}

export interface TabsGivenUp {
  /** Runs `step` while no turn starts. */
  readonly betweenTurns: OneAtATime["inTurn"];
  /**
   * What keeps the tabs of `application`, or with none of a new one, in their profile now: a turn
   * at work, a form that waits for Send it, or one on its way. Null once nothing does.
   */
  readonly keepsTabs: (
    application: number | undefined,
    sending: Leaving["sending"],
  ) => ProfileKept | null;
  /** Runs `move` while no turn starts, unless something keeps the tabs. */
  readonly movesTabs: (application: number | undefined, leaving: Leaving) => Promise<ProfileGiven>;
}

type Turns = Pick<Runs, "working" | "driven" | "readers"> & {
  readonly options: Pick<Runs["options"], "heldForms">;
};

export function tabsGivenUp(runs: Turns, starting: OneAtATime): TabsGivenUp {
  const keepsTabs: TabsGivenUp["keepsTabs"] = (application, sending) => {
    if (application !== undefined) {
      if (activityOf(runs, application).working) return "working";
      if (runs.options.heldForms(application).size > 0) return "held";
    }
    return sending() ? "sending" : null;
  };
  return {
    betweenTurns: starting.inTurn,
    keepsTabs,
    movesTabs: (application, { sending, move }) =>
      starting.inTurn(async () => {
        const kept = keepsTabs(application, sending);
        if (kept !== null) return kept;
        return move((leaves) => {
          const now = keepsTabs(application, leaves);
          if (now !== null || application === undefined) return now;
          forgetTab(runs.readers, application);
          tabOwners.forgetOwner(application);
          return null;
        });
      }),
  };
}
