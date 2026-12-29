// The jobs the person chose, each started as an application of its search by one yes
// (ARCHITECTURE §6.6), and those that go on by themselves once a usage limit resets.
import { CvNotFound, listCvs } from "@applycalm/core/cvs";
import { lookOf, toStart } from "@applycalm/core/job-looks";
import { goingOn, takeGoOn } from "@applycalm/core/job-yes";
import type { ChosenStarted, StartChosen } from "../shared/find-jobs.ts";
import { type Asker, checkStill, queueOf, THE_PAGE } from "./asker.ts";
import type { StartResult, StartsAs } from "./job-start.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { choiceOf } from "./run-agent.ts";
import { agentIn, type StandIns, stillShown } from "./stand-in.ts";

export interface ChosenOptions extends Pick<StandIns, "workspace" | "settings" | "agentOf"> {
  /** Starts the application of a link, as a link the person pastes does. */
  readonly start: (address: string, as: StartsAs) => Promise<StartResult>;
  /**
   * Keeps a yes to go on at the reset of the limit the run ended at, and answers if it waits. A
   * phone's stands only while `still` says that it is allowed.
   */
  readonly goOnAt: (application: number, run: number, still?: () => boolean) => Promise<boolean>;
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

export interface Chosen {
  /**
   * Starts each chosen job no application stands on yet, and answers how many that were. It ends
   * at once where they would go to another AI than the person was told, or a CV of theirs is gone.
   * Those a phone chose stand in the line as its own, and none starts once it is not allowed.
   */
  readonly start: (chosen: StartChosen, asker?: Asker) => Promise<ChosenStarted>;
  /** Ends once every yes given so far has started its jobs. */
  readonly settled: () => Promise<unknown>;
  readonly jobChanged: (application?: number) => Promise<void>;
  /** Asks for the waits an app that closed left out. */
  readonly resume: () => Promise<void>;
}

/** Starts one, or says that its CV went since the yes, and then nothing of it is kept. */
const startsOne =
  (start: ChosenOptions["start"]) =>
  async (...[address, as]: Parameters<typeof start>) => {
    try {
      return await start(address, as);
    } catch (error) {
      if (error instanceof CvNotFound) return { kind: "cvGone" } as const;
      throw error;
    }
  };

export function startsChosen(options: ChosenOptions): Chosen {
  const { workspace, goOnAt, changed } = options;
  const startOne = startsOne(options.start);
  // A second press finds the applications of the first.
  const starts = oneAtATime();
  const looks = oneAtATime();
  /** Whether the phone that chose an application is still allowed, for those of this run of the app. */
  const phones = new Map<number, () => boolean>();
  const startAll = async (chosen: StartChosen, asker: Asker): Promise<ChosenStarted> => {
    const { search, jobs, adjust, goOn, to } = chosen;
    const cvOf = new Map(jobs.map(({ job, cv }) => [Number(job), Number(cv)]));
    const cvs = (await workspace(listCvs)).map(({ id }) => id);
    if ([...cvOf.values()].some((cv) => !cvs.includes(cv))) return { kind: "cvGone", count: 0 };
    const { profile } = await workspace(lookOf(Number(search)));
    const { phone, still } = asker;
    const by = phone === undefined ? {} : { by: { phone, allowed: still } };
    let count = 0;
    for (const { id, address, title, gap } of await workspace(
      toStart(Number(search), [...cvOf.keys()]),
    )) {
      const cv = cvOf.get(id);
      if (cv === undefined) continue;
      // Two rows can be of one job, and one started on the employers' page meanwhile is started.
      if ((await workspace(toStart(Number(search), [id]))).length === 0) continue;
      const agent = await agentIn(options, search);
      if (!stillShown(agent, to)) return { kind: "agentChanged", count };
      checkStill(asker);
      const started = await startOne(address, {
        ...by,
        // The search can get another one before the application is there.
        chosen: choiceOf(agent),
        roleTitle: title,
        search: Number(search),
        profile: profile ?? undefined,
        yes: { cv, adjust, gap: gap?.text ?? null, goOn },
      });
      if (started.kind === "cvGone") return { kind: "cvGone", count };
      if (started.kind !== "started") continue;
      if (phone !== undefined) phones.set(started.application, still);
      changed(started.application);
      count += 1;
    }
    return { kind: "started", count };
  };
  const goesOn = async (application: number) => {
    // Taken before anything is asked, so a start of the app that knows of no phone finds it over.
    const run = await workspace(takeGoOn(application));
    const still = phones.get(application);
    // One refused, or of a phone the person removed, has the button on its page.
    if (run !== undefined && still?.() !== false) await goOnAt(application, run, still);
  };
  return {
    start: (chosen, asker = THE_PAGE) =>
      queueOf(starts, asker).inTurn(() => startAll(chosen, asker)),
    settled: starts.idle,
    jobChanged: async (application) => {
      if (application !== undefined) await looks.inTurn(() => goesOn(application));
    },
    resume: async () => {
      for (const application of await workspace(goingOn))
        await looks.inTurn(() => goesOn(application));
    },
  };
}
