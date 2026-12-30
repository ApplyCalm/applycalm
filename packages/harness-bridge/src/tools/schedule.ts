// The tool with which the agent schedules what comes after the application (ARCHITECTURE §3.6,
// after T3 Code's schedule_task): the day the person hears to follow up, or a line that says the
// employer's new jobs can be watched. It writes no word, and it follows and starts nothing. A
// change here is the owner's to read line by line (AGENTS.md, rule 28).
import { FollowTold, PlanKept, planFollowUp, tellOfFollowing } from "@applycalm/core/agent-plans";
import { MOST_PLAN_DAYS, PlanDays } from "@applycalm/core/plan-events";
import { RunEnded, RunNotFound } from "@applycalm/core/runs";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { SqlClient } from "effect/sql";

/** What the tool asks the app about, each time as it is then. */
export interface PlanCalls {
  /** Whether the person wants reminders to follow up at all. */
  readonly reminds: () => boolean;
  /** Whether the employer's job list can be followed, or is followed already. */
  readonly following: () => Promise<"none" | "open" | "followed">;
}

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

const DAILY = "daily";
const Plan = Schema.Struct({
  task: Schema.Literals(["follow_up", "scout"]),
  when: Schema.Union([PlanDays, Schema.Literal(DAILY)]),
});

// It adds a line to the feed, so it is not read-only. Strict refuses a call with words beside the two
// choices, so the agent hears that they went nowhere.
const ScheduleTask = Tool.make("ac_schedule_task", {
  description: `Schedule what comes after this application. You need it only for one of two things. task follow_up: the posting or the employer's page says when it answers those who applied, so the person's usual day to follow up is the wrong one. when is then a number of days from 1 to ${MOST_PLAN_DAYS}, counted from the day the person sends the application. They hear of it that day instead of on their usual one, and they can go back to the usual one. Take a day after the one the employer names, and don't guess one: without one, leave this out. When it names a date of the calendar, count from today, as most people send the application the day it is filled. task scout: the person said they want to hear of more jobs at this employer. when is then ${DAILY}. ApplyCalm tells them that it can look at this employer's own job list each day and say what is new, and only they can start that. You write no words, nothing is sent, and no agent starts later. A turn plans one follow-up, and an application tells of its employer once. Go on with your work at once.`,
  parameters: Plan,
  success: Schema.Struct({ shown: Schema.Literal(true) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Strict, true)
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false);

export const ScheduleToolkit = Toolkit.make(ScheduleTask);

const SHOWN: { readonly shown: true } = { shown: true };
const GO_ON = "Go on with your work.";
const no = (message: string) => Effect.fail({ message: `${message} ${GO_ON}` });

const MISFIT = `A follow_up takes a number of days from 1 to ${MOST_PLAN_DAYS} as when, and a scout takes ${DAILY}.`;
const NOT_LISTED =
  "This employer has no public job list that ApplyCalm can look at, so nothing was shown.";

/** A refusal the agent can act on, in words for it. Any other failure is a defect. */
const refusal = (error: unknown) => {
  if (error instanceof PlanKept)
    return no(
      error.usual
        ? "The person went back to their usual day to follow up, so it stays."
        : "This turn planned the follow-up already.",
    );
  if (error instanceof FollowTold)
    return no("The person was told already that this employer's jobs can be watched.");
  if (error instanceof RunEnded || error instanceof RunNotFound)
    return Effect.fail({ message: "This run has already ended." });
  return Effect.die(error);
};

const scheduleHandlers = (run: number, plans: PlanCalls) =>
  ScheduleToolkit.toLayer(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const scout = Effect.gen(function* () {
        const state = yield* Effect.promise(plans.following);
        if (state === "none") return yield* no(NOT_LISTED);
        if (state === "followed") return yield* no("The person follows this employer already.");
        return yield* tellOfFollowing(run).pipe(Effect.catch(refusal));
      });
      return {
        ac_schedule_task: ({ task, when }) => {
          const scheduling = () => {
            if (task === "follow_up" && when !== DAILY)
              return plans.reminds()
                ? planFollowUp(run, when).pipe(Effect.catch(refusal))
                : no("The person turned reminders to follow up off, so none was planned.");
            if (task === "scout" && when === DAILY) return scout;
            return Effect.fail({ message: MISFIT });
          };
          return Effect.suspend(scheduling).pipe(
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.as(SHOWN),
          );
        },
      };
    }),
  );

/** `ac_schedule_task` for run `run`, on the SQLite file the server opened. */
export const scheduleRegistration = (run: number, plans: PlanCalls) =>
  McpServer.toolkit(ScheduleToolkit).pipe(Layer.provide(scheduleHandlers(run, plans)));
