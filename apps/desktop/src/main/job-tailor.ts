// The tailoring turn the person's Tailor and fill starts (ARCHITECTURE §7, step 3): the agent reads
// the job, the CV the person chose and the entries it may cite, and proposes changes through the
// turn's one tool. The changes of its last call that passed the checks wait on the person.
import { listCvs } from "@applycalm/core/cvs";
import { recordedJob } from "@applycalm/core/fit";
import { toldAfterSite } from "@applycalm/core/attachments";
import { listEntries } from "@applycalm/core/profile";
import { keepTailoring, tailoringOf } from "@applycalm/core/tailor";
import { tailorTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startTailorTools } from "@applycalm/harness-bridge/tools/server";
import { bound, type Patch } from "@applycalm/resume-engine/patches";
import { Effect } from "effect";
import type { TurnScope, TurnTools } from "./job-run.ts";
import type { NextTurns } from "./job-next.ts";

/**
 * What the tailoring turn of `application` reads before it starts: the job, the chosen CV and its
 * entries. What the person wrote, with the pictures they attached, it reads once at work.
 */
const tailoringData = (folder: string, application: number) =>
  Effect.gen(function* () {
    const tailoring = yield* tailoringOf(application);
    const job = yield* recordedJob(folder, application);
    const cv = (yield* listCvs).find((found) => found.id === tailoring.cv);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${tailoring.cv} to tailor.`));
    const citable = (yield* listEntries).filter((entry) => tailoring.citable.includes(entry.id));
    return { tailoring, job, cv, citable };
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
  const { tailoring, job, cv, citable } = await next.workspace(
    tailoringData(next.folder, application),
  );
  const shown = { language: cv.language, title: cv.title, ...tailoring.tailorable };
  const turn: { run?: number; proposed?: readonly Patch[] } = {};
  const tools = ({ run }: TurnTools) => {
    turn.run = run;
    return startTailorTools({
      cv: tailoring.tailorable,
      citable: new Set(tailoring.citable),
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
    await next.workspace(keepTailoring(turn.run, bound(tailoring.tailorable, patches)));
    next.changed(application);
  };
  // Read once at work, so a message kept while the turn waited to start is in it.
  const told = () => next.workspace(toldAfterSite(next.folder, application));
  const words = async () => tailorTurn(job, shown, citable, await told());
  return { scope: { application, link, turn: words, tools }, keep };
}
