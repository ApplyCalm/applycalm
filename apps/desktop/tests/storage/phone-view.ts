// What the page shows of an application, for the tests of what a phone gets of it.
import assert from "node:assert/strict";
import { waitsOrNext } from "@applycalm/core/next-step";
import { runsOf } from "@applycalm/core/runs";
import { PhoneJob } from "@applycalm/core/phone-link/job";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { listedOf } from "../../src/main/applications-view.ts";
import { waitingCard } from "../../src/main/cv-approval.ts";
import { dueShown } from "../../src/main/job-resume.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { runAgent, shownAgent } from "../../src/main/run-agent.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { JobView } from "../../src/shared/job.ts";

const IDLE = { working: false, drives: false, personsTab: false, goingOn: false };

/** What the tabs say while they hold no form and nobody has one. */
export const NO_TAB = {
  user: undefined,
  formHeld: false,
  persons: () => false,
  tabOf: () => undefined,
  locked: false,
} as const;

/** What waits in `workspace`, asked at once, as a next step stood its moment before. */
export const readOf = (workspace: Workspace, persons = (_application: number) => false) => {
  const waits = (application: number) =>
    workspace(waitsOrNext(application, persons(application) ? "taken" : undefined));
  return { workspace, waits: Object.assign(waits, { settling: () => false }) };
};

/** The phone's view, which its own schema takes as it is. `user` had the tab last. */
export async function phoneViewOf(workspace: Workspace, view: JobView, user?: number, tab = {}) {
  const now = { ...NO_TAB, user, ...tab };
  const job = await phoneJob(readOf(workspace, now.persons), view, now);
  assert.deepEqual(Schema.decodeUnknownSync(PhoneJob)(JSON.parse(JSON.stringify(job))), job);
  return job;
}

/** When the last event of `kind` came to the runs of `application`. */
export async function toldAt(workspace: Workspace, application: number, kind: string) {
  const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
  return events.findLast((event) => event.kind === kind)?.at ?? assert.fail("It came");
}

/** What the page shows of the application, as jobView in job-view.ts reads it with no window. */
export async function viewOf(
  workspace: Workspace,
  application: number,
  parts: Partial<JobView> = {},
  words?: i18n,
): Promise<JobView> {
  const {
    due,
    left,
    picked,
    application: row,
    ...stored
  } = await workspace(storedJob(application));
  const last = stored.runs
    .flatMap(({ events }) => events)
    .findLast((event) => event.kind === "tailor");
  return {
    ...stored,
    application: listedOf(row),
    language: row.language,
    tailored:
      last === undefined || words === undefined
        ? null
        : await workspace(waitingCard(last.cv, last.patches, words)),
    ...IDLE,
    ...dueShown({ due, left }, false),
    formPictures: [],
    heldOpen: [],
    heldWaiting: [],
    agent: shownAgent(runAgent("/", { language: "en", appearance: "light" }, picked)),
    ...parts,
  };
}
