// The tailoring turn the person's Tailor and fill starts (ARCHITECTURE §7, step 3): the agent reads
// the job, the CV the person chose and the entries it may cite, and proposes changes through the
// turn's one tool. The changes of its last call that passed the checks wait on the person. After the
// person's comments on them, the next turn reads both and proposes its changes again.
import { everyCv } from "@applycalm/core/cvs";
import { recordedJob } from "@applycalm/core/fit";
import { listEntries } from "@applycalm/core/profile";
import { keepTailoring, tailoringOf } from "@applycalm/core/tailor";
import { askedTailoring, markAsked } from "@applycalm/core/tailor-ask";
import { type ProposedBefore, tailorTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startTailorTools } from "@applycalm/harness-bridge/tools/server";
import { bound, fitting, type Patch, type TailorableCv } from "@applycalm/resume-engine/patches";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { TurnScope, TurnTools } from "./job-run.ts";
import type { NextTurns } from "./job-next.ts";
import { readyAfterSite } from "./job-told.ts";

// A profile edit can exclude an entry and change its words in the same save.
// The CV and the entries it may cite must come from the same snapshot.
const tailoringSource = (application: number) =>
  Effect.gen(function* () {
    const tailoring = yield* tailoringOf(application);
    const cv = (yield* everyCv).find((found) => found.id === tailoring.cv);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${tailoring.cv} to tailor.`));
    const citable = (yield* listEntries).filter((entry) => tailoring.citable.includes(entry.id));
    return { tailoring, cv, citable, asked: yield* askedTailoring(application) };
  });

type Asked = Effect.Success<ReturnType<typeof askedTailoring>>;
interface Snapshot {
  readonly cv: TailorableCv;
  readonly citable: ReadonlySet<number>;
  readonly asked: Asked;
}

// What a change replaces is ApplyCalm's note, and the agent reads it in the CV.
const OURS = new Set(["line", "copies", "was"]);
const asProposed = (patch: Patch) =>
  Object.fromEntries(Object.entries(patch).filter(([key]) => !OURS.has(key)));

/** The changes the person read that still fit the CV, each with what they made of it. */
const proposedBefore = ({ cv, citable, asked }: Snapshot): readonly ProposedBefore[] | undefined =>
  asked &&
  fitting(cv, citable, asked.patches).map(({ index, patch }) => {
    const comment = asked.comments.find((found) => found.index === index)?.text;
    return {
      change: asProposed(patch),
      ...(comment === undefined ? {} : { comment }),
      ...(asked.dropped.includes(index) ? { turnedOff: true as const } : {}),
    };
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
   * the call. After the person's comments an early end keeps nothing, as the changes they read are
   * still there and the turn may have had more to correct. A turn that ended well with no call found
   * nothing to change, or left the changes the person had not turned off as they were.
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
  let snapshot: Snapshot | undefined;
  const words = async (stops: AbortSignal) => {
    // An exclusion can be saved while the turn waits or reads the person's attachments.
    const { told: read, now } = await readyAfterSite(next, application, stops);
    const { tailoring, cv, citable, asked } = await next.workspace(tailoringData(application));
    snapshot = { cv: tailoring.tailorable, citable: new Set(tailoring.citable), asked };
    if (asked !== undefined) await next.workspace(markAsked(application, "in_progress"));
    const proposed = proposedBefore(snapshot);
    const shown = { language: cv.language, title: cv.title, ...snapshot.cv };
    const told = { ...read, ...(await next.workspace(now)) };
    return tailorTurn(job, shown, citable, proposed ? { ...told, proposed } : told);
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
    const early = turn.proposed !== undefined && snapshot?.asked === undefined;
    if (turn.run === undefined || !(endedWell || early))
      return next.workspace(markAsked(application, "needs_you"));
    const { cv, asked } = sent();
    // Each change keeps the words of its line as the agent read the CV, so one whose line the
    // person edits or moves later is dropped (the owner, 2026-12-08).
    const left = asked?.patches.filter((_, index) => !asked.dropped.includes(index)) ?? [];
    const patches = turn.proposed === undefined ? left : bound(cv, turn.proposed);
    const keeping = keepTailoring(turn.run, patches);
    // The person may have approved the changes they read just before the turn, and that stands.
    const late = Effect.catchTag(keeping, "TailoringKept", (kept) =>
      asked === undefined ? Effect.fail(kept) : Effect.void,
    );
    await next.workspace(late);
  };
  return { scope: { application, link, turn: words, tools }, keep };
}
