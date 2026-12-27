// The steps that bring an application to its employer: a form let go, and the turn that fills one,
// or writes the pack or the email. Each asks as it is kept whether another application for the job
// was sent (fork-hold.ts), so one sent since the last look still holds it back.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { forkHold, noOtherSent } from "./fork-hold.ts";
import { noteLetGo } from "./held-forms.ts";
import { leaveLine } from "./leave-line.ts";
import { endYes } from "./limit-yes.ts";
import { tabWithPerson } from "./resume.ts";
import { changeStatus } from "./runs.ts";

/**
 * Notes that Send it, pressed at `pressed`, let `form` go, and that the person has the tab, unless
 * the form is in one of `theirs`, which no agent has. Answers false, and notes nothing, while they
 * were not told that another application for the job was sent.
 */
export const letGoAlone = (application: number, form: string, pressed: string, theirs = false) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const letting = Effect.gen(function* () {
      yield* noOtherSent(application);
      if (!theirs) yield* tabWithPerson(application);
      yield* noteLetGo(application, form, pressed);
      return true;
    });
    return yield* sql.withTransaction(letting);
  }).pipe(Effect.catchTag("OtherSent", () => Effect.succeed(false)));

/**
 * Whether something holds `application` back beside the others for its job. It then waits on its
 * person, so it leaves the line, and a yes of theirs for a usage limit's reset ends.
 */
export const leftToPerson = (application: number) =>
  Effect.gen(function* () {
    if ((yield* forkHold(application)) === undefined) return false;
    yield* endYes(application);
    yield* leaveLine(application);
    yield* changeStatus(application, "needs_you", ["in_progress"]);
    return true;
  });

/** Keeps the run `start` begins for a turn that delivers `application`, or none while it is held. */
export const startUnlessHeld = <E, R>(
  application: number,
  start: Effect.Effect<number | undefined, E, R>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const starting = Effect.gen(function* () {
      return (yield* leftToPerson(application)) ? undefined : yield* start;
    });
    return yield* sql.withTransaction(starting);
  });
