// The app's turns and one allowed phone, for the tests of what a phone asked for in the line.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { pairPhone } from "@applycalm/core/paired-devices";
import { runsOf } from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { phoneAsker } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { type JobRuns, jobRuns } from "../../src/main/job-run.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { phoneTries } from "../../src/main/phone-retry.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";
import { type Desk, deskOn } from "./phone-desk.ts";
import { viewOf } from "./phone-view.ts";

export const SEARCH = { recipient: { searchModel: null } };

/** A tab for every application, which no turn of these tests reaches. */
const kept: KeptPages = {
  room: () => true,
  waiting: () => 0,
  holders: () => [],
  given: () => undefined,
  turnsTabs: () => [],
  turnIn: () => undefined,
  turnOver: () => undefined,
  shown: () => undefined,
};

const newPhone = ({ workspace }: Desk) =>
  workspace(pairPhone({ name: "Rana’s phone", publicKey: new Uint8Array(randomBytes(32)) }));

/** An application whose CV is to be proposed next, which opens no page. */
export async function readJob(workspace: Workspace, folder: string): Promise<number> {
  const job = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...job, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  return application;
}

const untilIn =
  (signal: AbortSignal) =>
  async (done: () => boolean | Promise<boolean>): Promise<void> => {
    while (!(await done())) {
      signal.throwIfAborted();
      await setImmediate();
    }
  };

/** One start of the app, whose agent works on `first` until `release` when `atWork`. */
export async function started(desk: Desk, signal: AbortSignal, atWork = true) {
  const { workspace, access, data } = desk;
  const folder = `${data}/workspace`;
  const over = Promise.withResolvers<void>();
  // A test that failed leaves no turn at work, so its process ends.
  signal.addEventListener("abort", () => over.resolve());
  const ends: FakeEnd[] = atWork ? [{ released: () => over.promise }] : [];
  let harnesses = 0;
  /** How many may be at work, which a test raises for one to start beside another. */
  const places = { now: 1 };
  let tasks = 0;
  const base = await setup(
    workspace,
    folder,
    () => {
      harnesses += 1;
      return fakeHarness([], ends.shift() ?? {}, () => {
        tasks += 1;
        return Promise.resolve();
      });
    },
    "https://kestrel.example/jobs/1",
  );
  const forms = new Map<number, ReadonlySet<string>>();
  const heldForms = (application: number) => forms.get(application) ?? new Set<string>();
  const phoneAllowed = (phone: number) => access.allowed(phone);
  const asked = { phoneAllowed, places: () => places.now };
  const options = { ...base.options, ...asked, changed: () => undefined, kept, heldForms };
  const jobs = jobRuns(options);
  const { line } = jobs;
  assert.ok(line);
  const until = untilIn(signal);
  const first = base.application;
  const turn = { application: first, link: LINK, turn: words(LINK), tools: emptyServer };
  const going = atWork ? jobs.turnThenFit(turn) : Promise.resolve();
  if (atWork) await until(() => jobs.working(first));
  const count = async (application: number) => (await workspace(runsOf(application))).length;
  return {
    folder,
    first,
    forms,
    heldForms,
    jobs,
    line,
    until,
    places,
    count,
    /** How many turns got a harness. */
    harnesses: () => harnesses,
    tasks: () => tasks,
    release: async () => {
      over.resolve();
      await going;
    },
    /** Waits until `application` has more runs than `before` and its turns are over. */
    began: (id: number, before: number) =>
      until(async () => (await count(id)) > before && !jobs.goingOn(id) && !line.atWork(id)),
    /** Waits until the line is empty and nobody is at work. */
    quiet: () =>
      until(async () => {
        const { running, entries } = await line.view();
        return running.length === 0 && entries.length === 0;
      }),
  };
}
export type Started = Awaited<ReturnType<typeof started>>;

/** What a phone's answer on `application` starts once it is kept. */
export async function phoneAnswers(
  { access }: Desk,
  jobs: JobRuns,
  application: number,
  phone: number,
) {
  const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
  const current = askedBy(phoneAsker(still, phone), jobs.stillCurrent(application));
  await jobs.goOnUnlessAtWork(application, LINK, current);
}

/** A phone's Try again on `application`, as job-ipc.ts carries it out. */
export async function phoneTriesAgain(
  desk: Desk,
  app: Started,
  application: number,
  phone: number,
) {
  const { workspace, access } = desk;
  const { jobs, heldForms: formsOf } = app;
  const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
  const asked = askedBy(phoneAsker(still, phone), jobs.stillCurrent(application));
  const services = { workspace, held: { any: () => false, formsOf }, runs: jobs };
  const view = await viewOf(workspace, application, { turnDue: true });
  const current = await phoneTries(services, view, asked);
  const { sourceUrl } = await linkOf(workspace, application);
  await jobs.goOn(application, sourceUrl, sourceUrl === null ? SEARCH : undefined, current);
}

export const linkOf = async (workspace: Workspace, application: number) =>
  (await viewOf(workspace, application)).application;

/** The notes that a due turn of `application` never started, beside which Try again shows. */
export const notes = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application)))
    .flatMap(({ events }) => events)
    .filter((event) => event.kind === "ended" && event.reason === "stopped").length;

/** Phone access turned on, with one phone, until `body` is over. */
export async function withPhone(body: (desk: Desk, phone: number) => Promise<void>): Promise<void> {
  const desk = await deskOn();
  try {
    await desk.access.turn(true);
    // With a CV to propose, an application whose job is read has a turn due.
    await addSupportCv(desk.workspace);
    await body(desk, await newPhone(desk));
    assert.deepEqual(desk.faults, []);
  } finally {
    await desk.access.quit();
  }
}
