// The jobs the person chose, each started as an application of its search by one yes
// (ARCHITECTURE §6.6), and those that go on by themselves once a usage limit resets.
import { listCvs } from "@applycalm/core/cvs";
import { lookOf, toStart } from "@applycalm/core/job-looks";
import { goingOn, takeGoOn } from "@applycalm/core/job-yes";
import type { ChosenStarted, StartChosen } from "../shared/find-jobs.ts";
import type { StartResult, StartsAs } from "./job-start.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { agentIn, type StandIns, stillShown } from "./stand-in.ts";

export interface ChosenOptions extends Pick<StandIns, "workspace" | "settings" | "agentOf"> {
  /** Starts the application of a link, as a link the person pastes does. */
  readonly start: (address: string, as: StartsAs) => Promise<StartResult>;
  /** Keeps a yes to go on at the reset of the limit the run ended at, and answers if it waits. */
  readonly goOnAt: (application: number, run: number) => Promise<boolean>;
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

export interface Chosen {
  /**
   * Starts each chosen job no application stands on yet, and answers how many that were. It ends
   * at once where they would go to another AI than the person was told, or a CV of theirs is gone.
   */
  readonly start: (chosen: StartChosen) => Promise<ChosenStarted>;
  readonly jobChanged: (application?: number) => Promise<void>;
  /** Asks for the waits an app that closed left out. */
  readonly resume: () => Promise<void>;
}

export function startsChosen(options: ChosenOptions): Chosen {
  const { workspace, start, goOnAt, changed } = options;
  // A second press finds the applications of the first.
  const starts = oneAtATime();
  const looks = oneAtATime();
  const startAll = async (chosen: StartChosen): Promise<ChosenStarted> => {
    const { search, jobs, adjust, goOn, to } = chosen;
    const cvOf = new Map(jobs.map(({ job, cv }) => [Number(job), Number(cv)]));
    const cvs = (await workspace(listCvs)).map(({ id }) => id);
    if ([...cvOf.values()].some((cv) => !cvs.includes(cv))) return { kind: "cvGone" };
    const { profile } = await workspace(lookOf(Number(search)));
    let count = 0;
    for (const { id, address, title, gap } of await workspace(
      toStart(Number(search), [...cvOf.keys()]),
    )) {
      const cv = cvOf.get(id);
      if (cv === undefined) continue;
      // Two rows can be of one job, and one started on the employers' page meanwhile is started.
      if ((await workspace(toStart(Number(search), [id]))).length === 0) continue;
      if (!stillShown(await agentIn(options, search), to)) return { kind: "agentChanged", count };
      const started = await start(address, {
        roleTitle: title,
        search: Number(search),
        profile: profile ?? undefined,
        yes: { cv, adjust, gap: gap?.text ?? null, goOn },
      });
      if (started.kind !== "started") continue;
      changed(started.application);
      count += 1;
    }
    return { kind: "started", count };
  };
  const goesOn = async (application: number) => {
    const run = await workspace(takeGoOn(application));
    // One refused has the button on its page.
    if (run !== undefined) await goOnAt(application, run);
  };
  return {
    start: (chosen) => starts.inTurn(() => startAll(chosen)),
    jobChanged: async (application) => {
      if (application !== undefined) await looks.inTurn(() => goesOn(application));
    },
    resume: async () => {
      for (const application of await workspace(goingOn))
        await looks.inTurn(() => goesOn(application));
    },
  };
}
