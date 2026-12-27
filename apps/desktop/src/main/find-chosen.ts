// The jobs the person chose, each started as an application of its search by one yes
// (ARCHITECTURE §6.6), and those that go on by themselves once a usage limit resets.
import { limitEnd } from "@applycalm/core/limit-waits";
import { toStart } from "@applycalm/core/job-looks";
import { runsOf } from "@applycalm/core/runs";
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
   * at once where they would go to another AI than the person was told.
   */
  readonly start: (chosen: StartChosen) => Promise<ChosenStarted>;
  readonly jobChanged: (application?: number) => Promise<void>;
}

export function startsChosen(options: ChosenOptions): Chosen {
  const { workspace, start, goOnAt, changed } = options;
  // A second press finds the applications of the first.
  const starts = oneAtATime();
  const looks = oneAtATime();
  // Each application whose yes covers a limit too, with the last run it was kept for. A run waits
  // by it once, so a wait the person calls off stays off.
  const goesOn = new Map<number, number>();
  const startAll = async ({ search, jobs, goOn, to }: StartChosen): Promise<ChosenStarted> => {
    const rows = await workspace(toStart(Number(search), jobs.map(Number)));
    let count = 0;
    let first: number | undefined;
    for (const { address, title } of rows) {
      if (!stillShown(await agentIn(options, search), to)) return { kind: "agentChanged" };
      const started = await start(address, {
        roleTitle: title,
        search: Number(search),
        // The first takes the browser profile the list stands in, and the others follow it.
        from: first,
      });
      if (started.kind !== "started") continue;
      if (goOn) goesOn.set(started.application, 0);
      changed(started.application);
      first ??= started.application;
      count += 1;
    }
    return { kind: "started", count };
  };
  const jobChanged = async (application: number) => {
    const runs = await workspace(runsOf(application));
    const run = runs.at(-1)?.id;
    if (run === undefined || limitEnd(runs) === undefined || goesOn.get(application) === run)
      return;
    // Noted first, as the answer changes the application too, whatever it is. One refused has the
    // button on its page.
    goesOn.set(application, run);
    await goOnAt(application, run);
  };
  return {
    start: (chosen) => starts.inTurn(() => startAll(chosen)),
    jobChanged: async (application) => {
      if (application === undefined || !goesOn.has(application)) return;
      await looks.inTurn(() => jobChanged(application));
    },
  };
}
