// The tailoring turn the person's Tailor and fill starts (ARCHITECTURE §7, step 3): the agent reads
// the job, the CV the person chose and the entries it may cite, and proposes changes through the
// turn's one tool. The changes of its last call that passed the checks wait on the person.
import { listCvs } from "@applycalm/core/cvs";
import { recordedJob } from "@applycalm/core/fit";
import { listEntries } from "@applycalm/core/profile";
import { keepTailoring, tailoringOf } from "@applycalm/core/tailor";
import { tailorTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startTailorTools } from "@applycalm/harness-bridge/tools/server";
import { bound, type Patch, type TailorableCv } from "@applycalm/resume-engine/patches";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { TurnScope, TurnTools } from "./job-run.ts";
import type { NextTurns } from "./job-next.ts";
import { toldAfterSiteTo } from "./job-told.ts";

// A profile edit can exclude an entry and change its words in the same save.
// The CV and the entries it may cite must come from the same snapshot.
const tailoringSource = (application: number) =>
  Effect.gen(function* () {
    const tailoring = yield* tailoringOf(application);
    const cv = (yield* listCvs).find((found) => found.id === tailoring.cv);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${tailoring.cv} to tailor.`));
    const citable = (yield* listEntries).filter((entry) => tailoring.citable.includes(entry.id));
    return { tailoring, cv, citable };
  });

const tailoringData = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // A plain BEGIN lets the tool server write while tailoring reads its snapshot.
    return yield* sql
      .withTransaction(tailoringSource(application))
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
  });

/** A tailoring turn, and what keeps its changes once it ended. */
export interface Tailoring {
  readonly scope: TurnScope;
  /**
   * Keeps the changes the turn proposed last, even when it ended early, as when Codex stopped after
   * the call. A turn that ended well with no call found nothing to change.
   */
  readonly keep: (endedWell: boolean) => Promise<void>;
}

/** The tailoring turn of `application`, whose job link is `link`. */
export async function tailoringTurn(
  next: NextTurns,
  application: number,
  link: string,
): Promise<Tailoring> {
  const job = await next.workspace(recordedJob(next.folder, application));
  const turn: { run?: number; proposed?: readonly Patch[] } = {};
  let snapshot: { cv: TailorableCv; citable: ReadonlySet<number> } | undefined;
  const words = async () => {
    // An exclusion can be saved while the turn waits or reads the person's attachments.
    const told = await toldAfterSiteTo(next, application);
    const { tailoring, cv, citable } = await next.workspace(tailoringData(application));
    snapshot = { cv: tailoring.tailorable, citable: new Set(tailoring.citable) };
    const shown = { language: cv.language, title: cv.title, ...snapshot.cv };
    return tailorTurn(job, shown, citable, told);
  };
  // The server starts before the task is ready. Its calls must use the CV the agent read.
  const sent = () => {
    if (snapshot === undefined) throw new Error("The tailoring task has no CV yet.");
    return snapshot;
  };
  const tools = ({ run }: TurnTools) => {
    turn.run = run;
    return startTailorTools({
      get cv() {
        return sent().cv;
      },
      get citable() {
        return sent().citable;
      },
      propose: (patches) => {
        turn.proposed = patches;
      },
    });
  };
  const keep = async (endedWell: boolean) => {
    const patches = turn.proposed ?? (endedWell ? [] : undefined);
    if (turn.run === undefined || patches === undefined) return;
    // Each change keeps the words of its line as the agent read the CV, so one whose line the
    // person edits or moves later is dropped (the owner, 2026-12-08).
    await next.workspace(keepTailoring(turn.run, bound(sent().cv, patches)));
    next.changed(application);
  };
  return { scope: { application, link, turn: words, tools }, keep };
}
