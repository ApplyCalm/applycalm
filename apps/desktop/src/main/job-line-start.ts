// How an entry of the line starts once its turn comes (job-line.ts). What the person asked may be
// minutes old by then, so the turn is the one the application is due now.
import { sourceUrlOf } from "@applycalm/core/applications";
import type { Waiting } from "@applycalm/core/waiting-line";
import { type Confirmed, confirmedTurns, goOn, type NextTurns } from "./job-next.ts";
import { noting } from "./job-going.ts";
import { sameSend } from "./after-send.ts";
import { currentWhile, pageUsed } from "./fill-control.ts";
import { noteRefused, stopPrevious } from "./job-handover.ts";
import { type HandsBack, handedBackTurns } from "./hand-back.ts";
import { type JobLine, jobLine } from "./job-line.ts";
import type { LineOptions } from "./line-entries.ts";
import { type AnyScope, nextTurnsOf } from "./job-run.ts";
import { firstTurnWith } from "./job-start.ts";
import type { Runs } from "./job-tools.ts";
import { resumed } from "./job-resume.ts";
import { whileYesHolds } from "./limit-stands.ts";
import type { LineRests } from "./line-rests.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import { askedInLine } from "./phone-line.ts";

/** What the line needs beside the runs, and who else hears of the person's presses in a page. */
export interface LineAsks {
  /** Which applications in the line wait for a usage limit. Without it none does. */
  readonly lineRests?: LineRests;
  /** How many applications may be at work at once, as Settings says. One without it. */
  readonly places?: () => number;
  /** Hears that the person pressed in a page of `application`, or sent its form. */
  readonly pageUsed?: (application: number) => void;
}

/** What the runs do with the line, beside starting its turns. */
export interface Lined {
  /** The applications that wait for a place among those at work. None with one tab for all. */
  readonly line?: JobLine | undefined;
  /** The person pressed in a page of `application`, moved it from the browser bar or sent its form. */
  readonly used: (application: number, sent?: "sent") => void;
}

/** What the person agreed to as they asked. A yes to a provider covers one run, so no file has it. */
const agreedTo = (
  confirmed: Confirmed | undefined,
  { searchModel, searchAccount }: Pick<Waiting, "searchModel" | "searchAccount">,
): Confirmed | undefined =>
  confirmed ??
  (searchModel === undefined ? undefined : { recipient: { searchModel, searchAccount } });

/** `next`, whose first turn starts only while the line still has its application. */
function pickedTurns(next: NextTurns): NextTurns {
  let first = true;
  return {
    ...next,
    runTurn: (scope) => {
      const asked: AnyScope = first ? { ...scope, fromLine: true } : scope;
      first = false;
      return next.runTurn(asked);
    },
  };
}

/**
 * Starts the turns of `application`, whose page the person gave back before. Its turn before can end
 * slowly, so Take control works meanwhile, as in job-handover.ts.
 */
async function afterHandBack(...given: Parameters<typeof handedBackTurns>): Promise<void> {
  const [runs, application] = given;
  const stopping = stopPrevious(runs, { application });
  const begun = handedBackTurns(...given);
  await Promise.all([stopping, begun.then((of) => of?.turns)]);
}

/** How the runs start the turns an entry of the line is due. */
function entryStarts(
  runs: Runs,
  turns: ReturnType<typeof nextTurnsOf>,
  noted: ReturnType<typeof noting>,
) {
  const { workspace } = runs.options;
  const { unlessAtWork, retry, stillCurrent } = turns;
  return async (
    ...[one, { confirmed, again, ...asked }, unused, picked]: [
      ...Parameters<LineOptions["start"]>,
      picked: (next: NextTurns) => NextTurns,
    ]
  ) => {
    const { application, handedBack, chosen, phone } = one;
    const asks = currentWhile(stillCurrent(application), unused);
    const current = await askedInLine(runs, one, asks, asked);
    if (current === undefined) return;
    const { afterSend } = asked;
    if (handedBack && (!(await sameSend(workspace, application, afterSend)) || !current())) return;
    if (handedBack && confirmed === undefined) {
      const ready = async () => ({
        link: await workspace(sourceUrlOf(application)),
        current,
        afterSend,
      });
      const turnsOf: HandsBack["unlessAtWork"] = (...of) => picked(unlessAtWork(...of));
      return afterHandBack(runs, application, ready, { unlessAtWork: turnsOf, gaveBack: true });
    }
    const link = await workspace(sourceUrlOf(application));
    const agreed = agreedTo(confirmed, one);
    const base: NextTurns =
      again === true || phone?.again === true || agreed !== undefined
        ? retry(current)
        : unlessAtWork(current);
    const agreedOn = agreed === undefined ? base : confirmedTurns(base, agreed);
    const given = afterSend ? { ...agreedOn, asks: { ...agreedOn.asks, afterSend } } : agreedOn;
    const next = picked(chosen === undefined ? given : firstTurnWith(given, chosen));
    return noted(application, () =>
      whileYesHolds(runs, one, next, (turnsOf) => goOn(turnsOf, application, link, handedBack)),
    );
  };
}

/**
 * The turns of `runs`, which wait in a line where each application's page has a tab of its own. With
 * one tab for all, a turn takes over from the one at work.
 */
export function linedTurns(runs: Runs, starting: OneAtATime) {
  const { options, quitting } = runs;
  const { workspace, kept, lineRests: rests, places, changed, takeFailed: failed } = options;
  const line: JobLine | undefined =
    kept &&
    jobLine({
      workspace,
      kept,
      places,
      rests,
      changed,
      failed,
      quitting,
      latestRun: (application) => runs.latestRun.get(application),
      refused: (application) => noteRefused(runs, application),
      start: (one, asks, unused) => start(one, asks, unused, pickedTurns),
    });
  runs.line = line;
  const turns = nextTurnsOf(runs, starting, line?.up);
  const { unlessAtWork } = turns;
  const resumes = resumed(runs, { ...turns, line });
  const { stillCurrent } = resumes;
  const waits = (application: number) => line?.waits(application) === true;
  const noted = noting(runs, {
    stillCurrent,
    working: (application) => runs.working.has(application),
    waits,
  });
  const start = entryStarts(runs, { ...turns, stillCurrent }, noted);
  const handsBack: HandsBack = {
    unlessAtWork,
    ...(line === undefined
      ? {}
      : {
          line,
          start: (application, unused, { allowed, phone, afterSend }) => {
            const one = { application, handedBack: true };
            const given = phone === undefined ? one : { ...one, phone: { id: phone } };
            return start(given, { allowed, afterSend }, unused, (next) => next);
          },
        }),
  };
  /** Keeps `change`, after which a tab may have come free for the next in the line. */
  const freeing = async <T>(change: Promise<T>): Promise<T> => {
    try {
      return await change;
    } finally {
      await line?.next();
    }
  };
  const used = (application: number, sent?: "sent") => {
    pageUsed(runs, application);
    options.pageUsed?.(application);
    void line?.used(application, sent).catch(failed);
  };
  return { ...turns, resumes, line, handsBack, freeing, used };
}
