// How an entry of the line starts once its turn comes (job-line.ts). What the person asked may be
// minutes old by then, so the turn is the one the application is due now.
import { type Confirmed, confirmedTurns, goOn, type NextTurns } from "./job-next.ts";
import { noting } from "./job-going.ts";
import { currentWhile } from "./fill-control.ts";
import { stopPrevious } from "./job-handover.ts";
import { type HandsBack, handedBackTurns } from "./hand-back.ts";
import { type JobLine, jobLine, type LineOptions } from "./job-line.ts";
import { type Current, nextTurnsOf } from "./job-run.ts";
import { firstTurnWith } from "./job-start.ts";
import type { Runs } from "./job-tools.ts";
import { resumed } from "./job-resume.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { storedJob } from "./stored-job.ts";

/** What the person agreed to as they asked. A yes to a provider covers one run, so no file has it. */
const agreedTo = (
  confirmed: Confirmed | undefined,
  searchModel: string | null | undefined,
): Confirmed | undefined =>
  confirmed ?? (searchModel === undefined ? undefined : { recipient: { searchModel } });

/**
 * Starts the turns of `application`, whose page the person gave back before. The other turn loses
 * its tab at once and may end slowly, so Take control works meanwhile, as in job-handover.ts.
 */
async function afterHandBack(...given: Parameters<typeof handedBackTurns>): Promise<void> {
  const [runs, application] = given;
  const stopping = stopPrevious(runs, { application });
  const begun = handedBackTurns(...given);
  await Promise.all([stopping, begun.then((of) => of?.turns)]);
}

/**
 * The turns of `runs`, which wait in a line where each application's page has a tab of its own. With
 * one tab for all, a turn takes over from the one at work.
 */
export function linedTurns(runs: Runs, starting: OneAtATime) {
  const { options, quitting } = runs;
  const { workspace, kept, changed, takeFailed: failed } = options;
  const line: JobLine | undefined =
    kept &&
    jobLine({
      workspace,
      kept,
      changed,
      failed,
      quitting,
      start: (...entry) => start(...entry),
    });
  const turns = nextTurnsOf(runs, starting, line?.up);
  const { unlessAtWork, retry } = turns;
  const resumes = resumed(runs, turns);
  const { stillCurrent } = resumes;
  const waits = (application: number) => line?.waits(application) === true;
  const noted = noting(runs, {
    stillCurrent,
    working: (application) => runs.working.has(application),
    waits,
  });
  const linkOf = async (application: number) =>
    (await workspace(storedJob(application))).application.sourceUrl;
  const start: LineOptions["start"] = async (one, { confirmed, again }, unused) => {
    const { application, handedBack, chosen, searchModel } = one;
    if (handedBack && confirmed === undefined) {
      const ready = async () => ({
        link: await linkOf(application),
        current: stillCurrent(application),
      });
      return afterHandBack(runs, application, ready, { unlessAtWork, gaveBack: true });
    }
    const current: Current = currentWhile(stillCurrent(application), unused);
    const link = await linkOf(application);
    const agreed = agreedTo(confirmed, searchModel);
    const base: NextTurns =
      again === true || agreed !== undefined ? retry(current) : unlessAtWork(current);
    const asked = agreed === undefined ? base : confirmedTurns(base, agreed);
    const next = chosen === undefined ? asked : firstTurnWith(asked, chosen);
    return noted(application, () => goOn(next, application, link, handedBack));
  };
  const handsBack: HandsBack = {
    unlessAtWork,
    ...(line === undefined
      ? {}
      : { line, start: (application) => start({ application, handedBack: true }, {}, () => true) }),
  };
  /** Keeps `change`, after which a tab may have come free for the next in the line. */
  const freeing = async <T>(change: Promise<T>): Promise<T> => {
    try {
      return await change;
    } finally {
      await line?.next();
    }
  };
  const used = (application: number) => void line?.used(application).catch(failed);
  return { ...turns, resumes, line, handsBack, freeing, used };
}
