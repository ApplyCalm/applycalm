// The IPC handlers of the job scout (rule 26; ARCHITECTURE §6.4). The page names an employer and a
// job by their ids alone, and never gives the address an application starts on.
import { changeWords, dismissJob, listEmployers } from "@applycalm/core/followed-employers";
import { allAddresses, jobsOf } from "@applycalm/core/found-jobs";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import {
  ChangeWordsSchema,
  EmployerIdSchema,
  type FollowedEmployer,
  FollowJobSchema,
  FollowSchema,
  FoundJobIdSchema,
  SCOUT_CHANNELS,
} from "../shared/scout.ts";
import { type FollowedJobs, followedJobs } from "./followed-jobs.ts";
import { handle } from "./ipc.ts";
import { jobScout, type JobScoutOptions, scoutHourly } from "./job-scout.ts";
import { systemsStandIn } from "./test-run.ts";
import type { Workspace } from "./workspace.ts";

export interface ScoutServices extends Pick<JobScoutOptions, "workspace" | "start" | "failed"> {
  /** Tells the page that an application is new. */
  readonly changed: (application: number) => void;
}

async function shownEmployers(
  workspace: Workspace,
  { waiting }: FollowedJobs,
): Promise<readonly FollowedEmployer[]> {
  const all = await workspace(listEmployers);
  const waits = await waiting(all);
  return all.map(({ id, system, name, words, readAt, dueAt, problem, jobs, left }) => ({
    id: String(id),
    system,
    name,
    words,
    readAt,
    dueAt,
    problem,
    left,
    waiting: waits.get(id) ?? 0,
    jobs: jobs.map((job) => ({
      id: String(job.id),
      title: job.title,
      place: job.place,
      foundAt: job.foundAt,
    })),
  }));
}

/**
 * Answers the page, and looks for the lists due now and then each hour. `looksChanged` tells the page
 * and the phones that something of a list in Find jobs changed.
 */
export function serveScout(
  window: BrowserWindow,
  services: ScoutServices,
  looksChanged: () => void,
): void {
  const { workspace } = services;
  const changed = () => {
    if (window.isDestroyed()) return;
    window.webContents.send(SCOUT_CHANNELS.changed);
    // Each row of a list says whether its employer is followed, and what the person said of its job.
    looksChanged();
  };
  const standIn = systemsStandIn(process.env, APPLYCALM_TEST_BUILD);
  const scout = jobScout({ ...services, changed, standIn });
  const jobs = followedJobs(workspace, standIn);
  handle(window, SCOUT_CHANNELS.list, Schema.Undefined, () => shownEmployers(workspace, jobs));
  handle(window, SCOUT_CHANNELS.follow, FollowSchema, ({ address, words }) =>
    scout.follow(address, words),
  );
  handle(window, SCOUT_CHANNELS.followState, ApplicationIdSchema, (application) =>
    scout.followState(Number(application)),
  );
  handle(window, SCOUT_CHANNELS.followFrom, ApplicationIdSchema, (application) =>
    scout.followFrom(Number(application)),
  );
  handle(window, SCOUT_CHANNELS.followJob, FollowJobSchema, async ({ search, job }) => {
    const row = (await workspace(jobsOf(Number(search)))).find(({ id }) => id === Number(job));
    if (row === undefined) throw new Error("This job is on no list any more");
    const employer = await scout.followJob([...allAddresses([row])], row.company);
    return employer === undefined ? null : String(employer);
  });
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
