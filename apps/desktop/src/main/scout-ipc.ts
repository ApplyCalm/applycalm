// The IPC handlers of the job scout (rule 26; ARCHITECTURE §6.4). The page names an employer and a
// job by their ids alone, and never gives the address an application starts on.
import { changeWords, dismissJob, listEmployers } from "@applycalm/core/followed-employers";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import {
  ChangeWordsSchema,
  EmployerIdSchema,
  type FollowedEmployer,
  FollowSchema,
  FoundJobIdSchema,
  SCOUT_CHANNELS,
} from "../shared/scout.ts";
import { handle } from "./ipc.ts";
import { jobScout, type JobScoutOptions, scoutHourly } from "./job-scout.ts";
import { systemsStandIn } from "./test-run.ts";
import type { Workspace } from "./workspace.ts";

export interface ScoutServices extends Pick<JobScoutOptions, "workspace" | "start"> {
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

async function shownEmployers(workspace: Workspace): Promise<readonly FollowedEmployer[]> {
  const all = await workspace(listEmployers);
  return all.map(({ id, system, name, words, readAt, dueAt, problem, jobs, left }) => ({
    id: String(id),
    system,
    name,
    words,
    readAt,
    dueAt,
    problem,
    left,
    jobs: jobs.map((job) => ({ ...job, id: String(job.id) })),
  }));
}

/** Answers the page, and looks for the lists due now and then each hour. */
export function serveScout(window: BrowserWindow, services: ScoutServices): void {
  const { workspace } = services;
  const changed = () => {
    if (!window.isDestroyed()) window.webContents.send(SCOUT_CHANNELS.changed);
  };
  const standIn = systemsStandIn(process.env, APPLYCALM_TEST_BUILD);
  const scout = jobScout({ ...services, changed, standIn });
  handle(window, SCOUT_CHANNELS.list, Schema.Undefined, () => shownEmployers(workspace));
  handle(window, SCOUT_CHANNELS.follow, FollowSchema, ({ address, words }) =>
    scout.follow(address, words),
  );
  handle(window, SCOUT_CHANNELS.followState, ApplicationIdSchema, (application) =>
    scout.followState(Number(application)),
  );
  handle(window, SCOUT_CHANNELS.followFrom, ApplicationIdSchema, (application) =>
    scout.followFrom(Number(application)),
  );
  handle(window, SCOUT_CHANNELS.changeWords, ChangeWordsSchema, async ({ employer, words }) => {
    await workspace(changeWords(Number(employer), words));
    changed();
  });
  handle(window, SCOUT_CHANNELS.stop, EmployerIdSchema, (employer) => scout.stop(Number(employer)));
  handle(window, SCOUT_CHANNELS.start, FoundJobIdSchema, async (job) => {
    const started = await scout.start(Number(job));
    if (started.kind === "started") services.changed(Number(started.application));
    return started;
  });
  handle(window, SCOUT_CHANNELS.dismiss, FoundJobIdSchema, async (job) => {
    await workspace(dismissJob(Number(job)));
    changed();
  });
  scoutHourly(scout);
}
