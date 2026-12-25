// What a phone asked for, once its turn in the line comes (ARCHITECTURE §8): the phone may be
// removed by then, the app may have started again, and the person may have the tab. The store, the
// settings and Phone access are the real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { startFromWords } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { phoneAsker } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { requestOrder } from "../../src/main/job-request-order.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { type Desk, deskOn } from "./phone-desk.ts";
import { NO_TAB, readOf, viewOf } from "./phone-view.ts";
import {
  readJob,
  SEARCH,
  started,
  type Started,
  phoneAnswers,
  phoneTriesAgain,
  notes,
  withPhone,
} from "./phone-line-setup.ts";

const LIMIT = { timeout: 20_000 };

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

void test("what a phone asked for leaves the line as the person removes it", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const { workspace } = desk;
    const app = await started(desk, t.signal);
    desk.turns.removed = (removed) => app.line.leaveOf(removed);
    const [asked, answered] = [
      await readJob(workspace, app.folder),
      await readJob(workspace, app.folder),
    ];
    await app.jobs.goOnUnlessAtWork(asked, LINK);
    await phoneAnswers(desk, app.jobs, answered, phone);
    await desk.access.remove(phone);
    const left = async () => (await app.line.placeOf(answered)) === "out";
    await app.until(left);
    // Another application still works, and the computer offers Try again already.
    assert.equal(app.jobs.working(app.first), true);
    assert.equal(await notes(workspace, answered), 1);
    assert.equal(await workspace(statusOf(answered)), "needs_you");
    assert.deepEqual(await workspace(waitingLine), [{ application: asked, handedBack: false }]);
    const before = await app.count(asked);
    await app.release();
    await app.began(asked, before);
    await app.quiet();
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
        const { inLine, busy, retry, turn } = await phoneJob(readOf(workspace), view, NO_TAB);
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
