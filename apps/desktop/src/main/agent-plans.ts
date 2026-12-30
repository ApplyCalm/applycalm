// What ac_schedule_task asks the app about as it is called (ARCHITECTURE §3.6): whether the person
// wants reminders to follow up, and whether the employer's job list can be followed.
import type { PlanCalls } from "@applycalm/harness-bridge/tools/schedule";
import { followUpDaysOf, type Settings } from "../shared/settings.ts";
import { followStateIn } from "./job-scout.ts";
import { systemsStandIn } from "./test-run.ts";
import type { Workspace } from "./workspace.ts";

export function agentPlans(workspace: Workspace, settings: () => Settings) {
  const followState = followStateIn(workspace, systemsStandIn(process.env, APPLYCALM_TEST_BUILD));
  return (application: number): PlanCalls => ({
    reminds: () => followUpDaysOf(settings()) !== 0,
    following: () => followState(application),
  });
}
