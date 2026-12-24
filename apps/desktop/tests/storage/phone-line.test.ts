// What a phone asked for, once its turn in the line comes (ARCHITECTURE §8): the phone may be
// removed by then, the app may have started again, and the person may have the tab. The store, the
// settings and Phone access are the real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { addApplication, recordJob, statusOf } from "@applycalm/core/applications";
import { startFromWords } from "@applycalm/core/messages";
import { pairPhone } from "@applycalm/core/paired-devices";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { phoneAsker } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { type JobRuns, jobRuns } from "../../src/main/job-run.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { requestOrder } from "../../src/main/job-request-order.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { phoneTries } from "../../src/main/phone-retry.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { addSupportCv, approvedFill, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";
import { type Desk, deskOn } from "./phone-desk.ts";
import { viewOf } from "./phone-view.ts";

const LIMIT = { timeout: 20_000 };
const NO_TAB = { user: undefined, formHeld: false, persons: () => false };
const SEARCH = { recipient: { searchModel: null } };

/** A tab for every application, which no turn of these tests reaches. */
const kept: KeptPages = {
  take: () => undefined,
  room: () => true,
  waiting: () => 0,
  given: () => undefined,
  agentTabs: () => [],
  showsAgents: () => true,
};

const newPhone = ({ workspace }: Desk) =>
  workspace(pairPhone({ name: "Rana’s phone", publicKey: new Uint8Array(randomBytes(32)) }));

/** An application whose CV is to be proposed next, which opens no page. */
async function readJob(workspace: Workspace, folder: string): Promise<number> {
  const job = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...job, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  return application;
}

/** One start of the app, whose agent works on `first` until `release` when `atWork`. */
async function started(desk: Desk, signal: AbortSignal, atWork = true) {
  const { workspace, access, data } = desk;
  const folder = `${data}/workspace`;
  const over = Promise.withResolvers<void>();
  // A test that failed leaves no turn at work, so its process ends.
  signal.addEventListener("abort", () => over.resolve());
  const ends: FakeEnd[] = atWork ? [{ released: () => over.promise }] : [];
  const base = await setup(workspace, folder, () => fakeHarness([], ends.shift() ?? {}));
  const forms = new Map<number, ReadonlySet<string>>();
  const heldForms = (application: number) => forms.get(application) ?? new Set<string>();
  const phoneAllowed = (phone: number) => access.allowed(phone);
  const options = { ...base.options, changed: () => undefined, kept, heldForms, phoneAllowed };
  const jobs = jobRuns(options);
  assert.ok(jobs.line);
  const until = async (done: () => boolean | Promise<boolean>): Promise<void> => {
    if (await done()) return;
    signal.throwIfAborted();
    await setImmediate();
    return until(done);
  };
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
    line: jobs.line,
    until,
    count,
    release: async () => {
      over.resolve();
      await going;
    },
    /** Waits until `application` has more runs than `before` and its turns are over. */
    began: (application: number, before: number) =>
      until(async () => (await count(application)) > before && !jobs.goingOn(application)),
    /** Waits until the line is empty and nobody is at work. */
    quiet: () =>
      until(async () => {
        const { running, entries } = await (jobs.line?.view() ?? assert.fail("There is a line"));
        return running === null && entries.length === 0;
      }),
  };
}
type Started = Awaited<ReturnType<typeof started>>;

/** What a phone's answer on `application` starts once it is kept. */
async function phoneAnswers({ access }: Desk, jobs: JobRuns, application: number, phone: number) {
  const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
  const current = askedBy(phoneAsker(still, phone), jobs.stillCurrent(application));
  await jobs.goOnUnlessAtWork(application, LINK, current);
}

/** A phone's Try again on `application`, as job-ipc.ts carries it out. */
async function phoneTriesAgain(desk: Desk, app: Started, application: number, phone: number) {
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

const linkOf = async (workspace: Workspace, application: number) =>
  (await viewOf(workspace, application)).application;

/** The notes that a due turn of `application` never started, beside which Try again shows. */
const notes = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application)))
    .flatMap(({ events }) => events)
    .filter((event) => event.kind === "ended" && event.reason === "stopped").length;

/** Phone access turned on, with one phone, until `body` is over. */
async function withPhone(body: (desk: Desk, phone: number) => Promise<void>): Promise<void> {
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

void test("an answer from a phone waits at the front while another application works", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const { workspace } = desk;
    const app = await started(desk, t.signal);
    const [asked, answered] = [
      await readJob(workspace, app.folder),
      await readJob(workspace, app.folder),
    ];
    await app.jobs.goOnUnlessAtWork(asked, LINK);
    const before = await app.count(answered);
    await phoneAnswers(desk, app.jobs, answered, phone);
    assert.deepEqual(await workspace(waitingLine), [
      { application: answered, handedBack: false, phone: { id: phone } },
      { application: asked, handedBack: false },
    ]);
    assert.equal(app.jobs.working(app.first), true);
    assert.equal(await app.count(answered), before);
    await app.release();
    await app.began(answered, before);
    await app.quiet();
    assert.equal(await notes(workspace, answered), 0);
  }),
);

const NO_LONGER = {
  "it is removed": (desk: Desk, phone: number) => desk.access.remove(phone),
  "Phone access is off": ({ access }: Desk) => access.turn(false),
  "Phone access was off and is on again": async ({ access }: Desk) => {
    await access.turn(false);
    await access.turn(true);
  },
};

for (const [what, happens] of Object.entries(NO_LONGER))
  void test(
    `what a phone asked for leaves the line once ${what}, and the next starts`,
    LIMIT,
    (t) =>
      withPhone(async (desk, phone) => {
        const { workspace } = desk;
        const app = await started(desk, t.signal);
        const [asked, answered] = [
          await readJob(workspace, app.folder),
          await readJob(workspace, app.folder),
        ];
        await app.jobs.goOnUnlessAtWork(asked, LINK);
        await phoneAnswers(desk, app.jobs, answered, phone);
        const before = { asked: await app.count(asked), answered: await app.count(answered) };
        await happens(desk, phone);
        await app.release();
        await app.began(asked, before.asked);
        await app.quiet();
        assert.equal(await app.count(answered), before.answered);
        // The computer offers Try again, once.
        assert.equal(await notes(workspace, answered), 1);
        assert.equal(await workspace(statusOf(answered)), "needs_you");
        assert.equal(await app.line.placeOf(answered), "out");
      }),
  );

for (const [what, happens, starts] of [
  ["removed since", (desk: Desk, phone: number) => desk.access.remove(phone), 0],
  ["whose Phone access is off", ({ access }: Desk) => access.turn(false), 0],
  ["still allowed", () => Promise.resolve(), 1],
] as const)
  void test(
    `after a restart the store tells whether a phone ${what} may start its turn`,
    LIMIT,
    (t) =>
      withPhone(async (desk, phone) => {
        const app = await started(desk, t.signal);
        const [answered, asked] = [
          await readJob(desk.workspace, app.folder),
          await readJob(desk.workspace, app.folder),
        ];
        await phoneAnswers(desk, app.jobs, answered, phone);
        await app.jobs.goOnUnlessAtWork(asked, LINK);
        await app.jobs.quit();
        await desk.access.quit();
        const again = await deskOn(desk.data);
        try {
          await again.access.start();
          const next = await started(again, t.signal, false);
          const [entry] = await again.workspace(waitingLine);
          const before = { asked: await next.count(asked), answered: await next.count(answered) };
          assert.equal((await next.line.view()).entries[0]?.why, "restart");
          await happens(again, phone);
          await next.line.goOn();
          await next.began(asked, before.asked);
          await next.quiet();
          assert.equal((await next.count(answered)) - before.answered, starts);
          assert.equal(await notes(again.workspace, answered), 1 - starts);
          assert.equal(entry?.application, asked);
        } finally {
          await again.access.quit();
        }
      }),
  );

for (const [what, presses] of [
  ["asked for it too", (app: Started, id: number) => app.jobs.goOnUnlessAtWork(id, LINK)],
  ["pressed Start now", (app: Started, id: number) => app.line.startNow(id)],
] as const)
  void test(`an entry is the person's once they ${what} at the computer`, LIMIT, (t) =>
    withPhone(async (desk, phone) => {
      const app = await started(desk, t.signal);
      const answered = await readJob(desk.workspace, app.folder);
      await phoneAnswers(desk, app.jobs, answered, phone);
      const before = await app.count(answered);
      await presses(app, answered);
      await desk.access.remove(phone);
      await app.release();
      await app.began(answered, before);
      await app.quiet();
      assert.equal(await notes(desk.workspace, answered), 0);
    }),
  );

void test("an entry the person asked for stays theirs when a phone answers too", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const answered = await readJob(desk.workspace, app.folder);
    await app.jobs.goOnUnlessAtWork(answered, LINK);
    await phoneAnswers(desk, app.jobs, answered, phone);
    const before = await app.count(answered);
    await desk.access.remove(phone);
    await app.release();
    await app.began(answered, before);
    await app.quiet();
  }),
);

void test("a phone removed as its answer is kept leaves Try again and joins nothing", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const answered = await readJob(desk.workspace, app.folder);
    const { access, workspace } = desk;
    const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
    const current = askedBy(phoneAsker(still, phone), app.jobs.stillCurrent(answered));
    await access.remove(phone);
    await app.jobs.goOnUnlessAtWork(answered, LINK, current);
    assert.deepEqual(await workspace(waitingLine), []);
    assert.equal(await notes(workspace, answered), 1);
    await app.release();
  }),
);

/** What the person does with the page of an application while a phone's Try again on it waits. */
const TAKES = {
  "used its page": ({ jobs }: Started, id: number) => jobs.used(id),
  "has a form that waits for Send it": ({ forms }: Started, id: number) =>
    void forms.set(id, new Set(["4f0c"])),
};

for (const [what, takes] of Object.entries(TAKES))
  void test(`a phone's Try again leaves the line when the person ${what} by then`, LIMIT, (t) =>
    withPhone(async (desk, phone) => {
      const { workspace } = desk;
      const app = await started(desk, t.signal);
      const failed = await approvedFill(workspace, app.folder, [ORCHARD]);
      const fill = await workspace(startRun(failed, "codex"));
      await workspace(endRun(fill, "failed", { kind: "ended", reason: "stopped" }));
      const asked = await readJob(workspace, app.folder);
      await phoneTriesAgain(desk, app, failed, phone);
      const [entry] = await workspace(waitingLine);
      assert.deepEqual(entry?.phone, { id: phone, again: true });
      await app.jobs.goOnUnlessAtWork(asked, LINK);
      const before = { asked: await app.count(asked), failed: await app.count(failed) };
      takes(app, failed);
      await app.release();
      await app.began(asked, before.asked);
      await app.quiet();
      assert.equal(await app.count(failed), before.failed);
      assert.notEqual(await app.line.placeOf(failed), "waits");
    }),
  );

void test(
  "a phone's Try again starts beside a form of another application, which keeps its own tab",
  LIMIT,
  (t) =>
    withPhone(async (desk, phone) => {
      const { workspace } = desk;
      const app = await started(desk, t.signal);
      const search = await workspace(startFromWords("Orchard Lane, support engineer"));
      await phoneTriesAgain(desk, app, search, phone);
      const before = await app.count(search);
      app.forms.set(app.first, new Set(["4f0c"]));
      await app.release();
      await app.began(search, before);
      await app.quiet();
    }),
);

/** What a phone asks of an application that names no page yet, while a form of it is held. */
for (const [what, starts] of [
  ["Try again", 0],
  ["yes to its site", 1],
] as const)
  void test(
    `a phone's ${what} starts ${String(starts)} turns while a form waits for Send it`,
    LIMIT,
    (t) =>
      withPhone(async (desk, phone) => {
        const { workspace } = desk;
        const app = await started(desk, t.signal);
        const search = await workspace(startFromWords("Orchard Lane, support engineer"));
        if (starts === 0) await phoneTriesAgain(desk, app, search, phone);
        else {
          const still = (await desk.access.allowed(phone)) ?? assert.fail("The phone is allowed");
          const current = askedBy(phoneAsker(still, phone), app.jobs.stillCurrent(search));
          await app.jobs.goOn(search, null, SEARCH, current);
        }
        const before = await app.count(search);
        app.forms.set(search, new Set(["4f0c"]));
        await app.release();
        await app.quiet();
        assert.equal((await app.count(search)) - before, starts);
      }),
  );

void test(
  "a phone takes its application out of the line, and a late Stop changes nothing",
  LIMIT,
  (t) =>
    withPhone(async (desk, phone) => {
      const app = await started(desk, t.signal);
      const { workspace } = desk;
      const answered = await readJob(workspace, app.folder);
      await phoneAnswers(desk, app.jobs, answered, phone);
      const seen = async () => {
        const waitsInLine = (await app.line.placeOf(answered)) === "waits";
        const view = await viewOf(workspace, answered, {
          turnDue: true,
          ...(waitsInLine ? { waitsInLine } : {}),
        });
        const { inLine, busy, retry, turn } = await phoneJob(workspace, view, NO_TAB);
        return { inLine, busy, turn, tries: retry !== null };
      };
      assert.deepEqual(await seen(), { inLine: true, busy: true, turn: null, tries: false });
      const { stop } = requestOrder(app.jobs, new Map());
      const application = String(answered);
      await stop({ application, turnId: 1 });
      // Its Stop can wait behind another step, and the person remove the phone meanwhile.
      await stop(
        { application, inLine: true },
        phoneAsker(() => false, phone),
      );
      assert.equal(await app.line.placeOf(answered), "waits");
      const before = await app.count(answered);
      await stop({ application, inLine: true });
      assert.deepEqual(await workspace(waitingLine), []);
      assert.deepEqual(await seen(), { inLine: undefined, busy: false, turn: null, tries: true });
      await app.release();
      await app.quiet();
      assert.equal(await app.count(answered), before);
    }),
);

void test(
  "a phone's Hand back waits as the phone's, and starts nothing once it is removed",
  LIMIT,
  (t) =>
    withPhone(async (desk, phone) => {
      const { workspace, access } = desk;
      const app = await started(desk, t.signal);
      const filled = await approvedFill(workspace, app.folder, [ORCHARD]);
      await workspace(endRun(await workspace(startRun(filled, "codex")), "ended"));
      const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
      const current = askedBy(phoneAsker(still, phone), app.jobs.stillCurrent(filled));
      await app.jobs.handBack(filled, () => Promise.resolve({ link: ORCHARD, current }));
      const entry = { application: filled, handedBack: true, phone: { id: phone } };
      assert.deepEqual(await workspace(waitingLine), [entry]);
      const before = await app.count(filled);
      await access.remove(phone);
      await app.release();
      await app.quiet();
      assert.equal(await app.count(filled), before);
      // Nothing began on its page, which waits for the person again.
      assert.equal(await workspace(statusOf(filled)), "needs_you");
      assert.equal(await app.line.placeOf(filled), "out");
    }),
);

void test("the app that quits as a phone's answer joins keeps the whole entry", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const answered = await readJob(desk.workspace, app.folder);
    const joining = phoneAnswers(desk, app.jobs, answered, phone);
    await app.until(() => app.jobs.goingOn(answered));
    await Promise.all([app.jobs.quit(), joining]);
    assert.deepEqual(await desk.workspace(waitingLine), [
      { application: answered, handedBack: false, phone: { id: phone } },
    ]);
  }),
);
