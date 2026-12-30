// What a turn may see of the person's other applications, and what holds once it looked (ARCHITECTURE
// §3.6). A page can hold words that steer the agent, so nothing of another application goes into a
// page, or to another provider, without the person seeing it first.
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { Target } from "@applycalm/browser-engine/guard/navigate";
import type { AfterLook } from "@applycalm/harness-bridge/tools/browser";
import type { HelperRunner } from "@applycalm/harness-bridge/tools/helpers";
import type { PlanCalls } from "@applycalm/harness-bridge/tools/schedule";
import type { ThreadCalls } from "@applycalm/harness-bridge/tools/threads";
import type { Language } from "../shared/settings.ts";
import type { CopiesApplication } from "./browser-profiles.ts";
import type { TurnRun } from "./job-browser.ts";
import type { Runs } from "./job-tools.ts";
import { turnProposals } from "./proposed-jobs.ts";
import { turnMessages } from "./sent-on.ts";
import { turnCopies } from "./suggested-copies.ts";
import { threadWaits } from "./thread-waits.ts";
import { AWAY_MS, holdOf } from "./turn-steps.ts";

/** What a turn reads in the settings, each time as they are then. */
export interface SettingsRead {
  /** Whether the person lets the agent look at their other applications. No tool without it. */
  readonly looksAtOthers?: () => boolean;
  /** What `ac_schedule_task` asks for a turn of `application`. No tool without it. */
  readonly plans?: (application: number) => PlanCalls;
  /** The app's language, which the agent writes to the person in. */
  readonly appLanguage: () => Language;
}

/** What a turn's looks work with. */
export interface LooksOptions extends SettingsRead {
  /** Makes a copy with the browser profile of the first one. The workspace alone without it. */
  readonly copies?: CopiesApplication;
}

/** What one turn has of the person's other applications. */
export interface TurnLooks {
  /** What its thread tools work with, or nothing for a turn that gets none. */
  readonly threads: ThreadCalls | undefined;
  /** Whether its agent looked at another application. This holds until the turn ends. */
  readonly looked: () => boolean;
}

/**
 * The looks of the turn `scope`. `onTab` tells whether the turn has the application's tab. A turn
 * with the person's own setup gets none, as its shell and its own web tools ask by no step card.
 */
export function turnLooks(
  runs: Pick<Runs, "options" | "approvals" | "ownSetups" | "working" | "driven" | "going" | "line">,
  scope: Pick<TurnRun, "application" | "run" | "ended" | "agent">,
  onTab: () => boolean,
): TurnLooks {
  const { options, ownSetups } = runs;
  let looks = false;
  const looked = () => looks;
  const allowed = async () => options.looksAtOthers?.() === true;
  if (ownSetups.has(scope.run) || options.looksAtOthers?.() !== true)
    return { threads: undefined, looked };
  const waits = { holdMs: holdOf(scope.agent), awayMs: AWAY_MS, gate: { taken: false } };
  const threads: ThreadCalls = {
    application: scope.application,
    allowed,
    looked: () => {
      const first = !looks;
      looks = true;
      return first && onTab();
    },
    propose: turnProposals(runs, scope, looked, waits),
    queue: turnMessages(runs, scope, waits),
    copy: turnCopies(runs, scope, waits),
    wait: threadWaits(runs, scope, allowed),
  };
  return { threads, looked };
}

const AFTER_LOOK: AfterLook = { refused: "looked_at_others" };

/** Why a turn that looked may not make `move`, which no card shows and a page can read. */
export function afterLook(looked: () => boolean, move: Act | Target): AfterLook | undefined {
  const unseen = ["scroll", "snapshot-link", "site-home"].includes(move.kind);
  return unseen && looked() ? AFTER_LOOK : undefined;
}

const AS_YOU_ONLY =
  "You looked at the person's other applications in this turn, so a helper runs only on your own provider and model. Start it with no harness and no model named.";

/**
 * `helpers`, on the turn's own provider and model alone once its agent looked. A model can belong
 * to another company too, as OpenCode's do.
 */
export const helpersAfterLook = (helpers: HelperRunner, looked: () => boolean): HelperRunner => ({
  ...helpers,
  delegate: async (input) =>
    looked() && (input.harness !== undefined || input.model !== undefined)
      ? { ok: false, message: AS_YOU_ONLY }
      : helpers.delegate(input),
});
