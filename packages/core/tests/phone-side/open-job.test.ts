// An application open on the phone: what it shows, and what became of each press on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "../../src/phone-link/job.ts";
import { NEW_REVIEW } from "../../src/phone-side/cv-review.ts";
import type { Press } from "../../src/phone-side/press.ts";
import { CALL_MS } from "../../src/phone-side/calls.ts";
import { connection, LIMIT, needs, nextCall } from "./phone-here.ts";
import {
  ANSWER,
  ANSWERED,
  callsOf,
  callTo,
  CHANGES,
  COMMENTS,
  give,
  JOB,
  opened,
  refuse,
} from "./open-here.ts";

void test("the application is read again each time the computer says it changed", LIMIT, () =>
  opened(async ({ at, guest, job, shown }) => {
    assert.deepEqual(job.shown(), {
      job: JOB,
      old: false,
      missing: false,
      sending: undefined,
      told: undefined,
      picked: {},
      review: NEW_REVIEW,
    });
    const other = Promise.withResolvers<void>();
    const leave = at.link.onMessage((message) => {
      if (message.type === "jobChanged" && message.application === "8") other.resolve();
    });
    await guest.end.send({ type: "jobChanged", application: "8" });
    await other.promise;
    leave();
    assert.equal(
      at.clock.waiting.some(({ ms }) => ms === CALL_MS),
      false,
    );
    assert.equal(callsOf(guest, "getJob").length, 1);
    await guest.end.send({ type: "jobChanged", application: "7" });
    const read = await callTo(guest, "getJob", 2);
    assert.equal(read.input, "7");
    await give(guest, read, ANSWERED);
    await shown((one) => one.job?.busy === true);
    assert.equal(callsOf(guest, "getJob").length, 2);
  }),
);

void test("changes that come during a read are read once more, and no more than that", LIMIT, () =>
  opened(async ({ guest, shown }) => {
    const change = { type: "jobChanged", application: "7" } as const;
    await guest.end.send(change);
    const second = await callTo(guest, "getJob", 2);
    await guest.end.send(change);
    await guest.end.send(change);
    await give(guest, second, JOB);
    await give(guest, await callTo(guest, "getJob", 3), ANSWERED);
    await shown((one) => one.job?.busy === true);
    assert.equal(callsOf(guest, "getJob").length, 3);
  }),
);

void test(
  "an answer goes once, and the presses stay off until the application is read",
  LIMIT,
  () =>
    opened(async ({ guest, job, shown }) => {
      const sent = job.press(ANSWER);
      void job.press({ ...ANSWER, input: { ...ANSWER.input, text: "Twice." } });
      const call = await callTo(guest, "answerQuestion");
      assert.deepEqual(call.input, ANSWER.input);
      assert.equal(job.shown().sending, ANSWER);
      await give(guest, call);
      await sent;
      assert.equal(job.shown().sending, ANSWER);
      await give(guest, await callTo(guest, "getJob", 2), ANSWERED);
      const { told, job: now } = await shown((one) => one.sending === undefined);
      assert.deepEqual([told, now], [undefined, ANSWERED]);
      assert.equal(callsOf(guest, "answerQuestion").length, 1);
    }),
);

void test("an answer that came too late says so and shows what waits now", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    void job.press(ANSWER);
    await refuse(guest, await callTo(guest, "answerQuestion"));
    const asked = "2026-12-27T09:00:00.000Z";
    const site = { address: "https://jobs.example/7", domain: "jobs.example", asked };
    const next = { ...ANSWERED, busy: false, turn: null, waits: "site", site } as const;
    await give(guest, await callTo(guest, "getJob", 2), next);
    const { told, job: now } = await shown((one) => one.sending === undefined);
    assert.deepEqual([told, now?.site], ["changed", site]);
  }),
);

void test("a press tells whether the computer took it", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    const taken = job.press(ANSWER);
    assert.equal(await job.press(ANSWER), false);
    await give(guest, await callTo(guest, "answerQuestion"));
    assert.equal(await taken, true);
    await give(guest, await callTo(guest, "getJob", 2), JOB);
    await shown((one) => one.sending === undefined);

    const refused = job.press(ANSWER);
    await refuse(guest, await callTo(guest, "answerQuestion", 2));
    assert.equal(await refused, false);
    await give(guest, await callTo(guest, "getJob", 3), JOB);
    await shown((one) => one.sending === undefined);

    const lost = job.press(ANSWER);
    await callTo(guest, "answerQuestion", 3);
    guest.end.end();
    assert.equal(await lost, false);
  }),
);

void test("an answer the computer refused and still waits for can be sent again", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    job.write(3, { text: "I love them.", save: true });
    void job.press(ANSWER);
    await refuse(guest, await callTo(guest, "answerQuestion"));
    await give(guest, await callTo(guest, "getJob", 2), JOB);
    assert.equal((await shown((one) => one.sending === undefined)).told, "notTaken");
    assert.deepEqual(job.draft(3), { text: "I love them.", save: true });
    void job.press(ANSWER);
    await callTo(guest, "answerQuestion", 2);
    assert.equal(job.shown().told, undefined);
  }),
);

void test(
  "a press to send again is not asked for once the computer waits for it no more",
  LIMIT,
  () =>
    opened(async ({ guest, job, shown }) => {
      void job.press(ANSWER);
      await refuse(guest, await callTo(guest, "answerQuestion"));
      await give(guest, await callTo(guest, "getJob", 2), JOB);
      await shown((one) => one.told === "notTaken");
      await guest.end.send({ type: "jobChanged", application: "7" });
      await give(guest, await callTo(guest, "getJob", 3), ANSWERED);
      assert.equal((await shown((one) => one.job?.busy === true)).told, "answered");
    }),
);

const TURN: PhoneJob = { ...ANSWERED, turn: null, inLine: true };
const READY: PhoneJob = { ...JOB, questions: [], waits: "ready" };
const OTHER_CV: PhoneJob = { ...JOB, cvChanges: { ...CHANGES, revision: "b" } };
const START = { name: "startWaiting", input: "7" } as const satisfies Press;
const APPLIED = {
  name: "moveApplication",
  input: { application: "7", status: "applied" },
} as const satisfies Press;
const APPROVAL = {
  name: "approveCv",
  input: { application: "7", revision: "a", kept: [], own: true },
} as const satisfies Press;
for (const [press, answer, now, told] of [
  [APPROVAL, true, ANSWERED, undefined],
  [APPROVAL, "changed", OTHER_CV, "cvChanged"],
  // No CV waits any more, so there is none to review again.
  [APPROVAL, "changed", JOB, "changed"],
  [APPROVAL, "notWaiting", ANSWERED, "changed"],
  [APPROVAL, "agentAtWork", { ...JOB, cvChanges: CHANGES }, "cvAtWork"],
  // The computer answers comments with false for both reasons.
  [COMMENTS, false, OTHER_CV, "cvChanged"],
  [COMMENTS, false, JOB, "changed"],
  [COMMENTS, false, { ...JOB, cvChanges: CHANGES }, "cvAtWork"],
  [START, true, ANSWERED, undefined],
  // No page is free for it, so it waits on.
  [START, false, TURN, "notTaken"],
  [START, false, ANSWERED, "changed"],
  [APPLIED, false, READY, "notTaken"],
] as const)
  void test(`${press.name} answered ${String(answer)} is told as ${told}`, LIMIT, () =>
    opened(async ({ guest, job, shown }) => {
      void job.press(press);
      await give(guest, await callTo(guest, press.name), answer);
      await give(guest, await callTo(guest, "getJob", 2), now);
      assert.equal((await shown((one) => one.sending === undefined)).told, told);
    }),
  );

for (const [became, now, told] of [
  ["did not arrive", JOB, "notArrived"],
  ["arrived", ANSWERED, "answered"],
] as const)
  void test(
    `an answer cut off by a lost connection that ${became} is never sent again`,
    LIMIT,
    () =>
      opened(async ({ at, guest, job, shown }) => {
        job.write(3, { text: "I love them.", save: true });
        void job.press(ANSWER);
        await callTo(guest, "answerQuestion");
        guest.end.end();
        const cut = await shown((one) => one.told !== undefined);
        assert.deepEqual([cut.told, cut.old, cut.job], ["lost", true, JOB]);
        await nextCall(at.clock);
        const back = await at.computer.guest(2);
        await back.end.allow(at.computer.place);
        await connection(at.link, "open");
        await give(back, await callTo(back, "getJob"), now);
        const after = await shown((one) => one.sending === undefined);
        assert.deepEqual([after.told, after.old, after.job], [told, false, now]);
        assert.deepEqual(callsOf(back, "answerQuestion"), []);
        const kept = told === "notArrived" ? { text: "I love them.", save: true } : undefined;
        assert.deepEqual(job.draft(3), kept);
      }),
  );

void test(
  "a call that nobody answers ends, and the application says what became of it",
  LIMIT,
  () =>
    opened(async ({ at, guest, job, shown }) => {
      void job.press(ANSWER);
      const call = await callTo(guest, "answerQuestion");
      const wait = at.clock.waiting.find(({ ms }) => ms === CALL_MS);
      wait?.run();
      await give(guest, await callTo(guest, "getJob", 2), JOB);
      assert.equal((await shown((one) => one.sending === undefined)).told, "notArrived");
      await guest.end.send({ type: "jobChanged", application: "7" });
      const later = await callTo(guest, "getJob", 3);
      const pending = at.clock.waiting.find(({ ms }) => ms === CALL_MS);
      assert.ok(pending);
      const late = Promise.withResolvers<void>();
      const leave = at.link.onMessage((message) => {
        if (message.type === "answer" && message.id === call.id) late.resolve();
      });
      await give(guest, call);
      await late.promise;
      leave();
      assert.ok(at.clock.waiting.includes(pending));
      assert.deepEqual(job.shown().job, JOB);
      await give(guest, later, ANSWERED);
      await shown((one) => one.job?.busy === true);
    }),
);

void test("nothing can be pressed on an application from an earlier connection", LIMIT, () =>
  opened(async ({ at, guest, job, shown }) => {
    at.link.back();
    await shown((one) => one.old);
    await job.press(ANSWER);
    at.link.front();
    const back = await at.computer.guest(2);
    await back.end.allow(at.computer.place);
    const read = await callTo(back, "getJob");
    assert.equal(job.shown().old, true);
    await give(back, read, JOB);
    await shown((one) => !one.old);
    assert.deepEqual([...callsOf(guest, "answerQuestion"), ...callsOf(back, "answerQuestion")], []);
  }),
);

void test("what was said about a press goes away with the connection", LIMIT, () =>
  opened(async ({ at, guest, job, shown }) => {
    void job.press(ANSWER);
    await refuse(guest, await callTo(guest, "answerQuestion"));
    await give(guest, await callTo(guest, "getJob", 2), JOB);
    await shown((one) => one.told === "notTaken");
    at.link.back();
    assert.equal((await shown((one) => one.old)).told, undefined);
  }),
);

void test("what was said about a press goes once the person closes it", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    void job.press(APPROVAL);
    await give(guest, await callTo(guest, "approveCv"), "changed");
    await give(guest, await callTo(guest, "getJob", 2), OTHER_CV);
    await shown((one) => one.told === "cvChanged");
    job.heard();
    assert.equal(job.shown().told, undefined);
  }),
);

void test("a job the person skipped is said to be skipped", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    void job.press({ name: "skipJob", input: "7" });
    await give(guest, await callTo(guest, "skipJob"));
    const still: PhoneJob = { ...JOB, waits: null, questions: [] };
    await give(guest, await callTo(guest, "getJob", 2), still);
    assert.equal((await shown((one) => one.sending === undefined)).told, "skipped");
    // The person took it up again at the computer, so the word is over, also once nothing waits.
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 3), ANSWERED);
    assert.equal((await shown((one) => one.job?.busy === true)).told, undefined);
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 4), still);
    assert.equal((await shown((one) => one.job?.busy === false)).told, undefined);
  }),
);

void test("the CV and the language picked stay for the same proposal alone", LIMIT, () => {
  const fit = { proposed: "1", reasons: [], strengths: [], gaps: [], language: "en", cvs: [] };
  const fitting = (change: object) => ({ ...JOB, cvChanges: null, fit: { ...fit, ...change } });
  return opened(async ({ guest, job, shown }) => {
    const next = async (change: object, count: number) => {
      await guest.end.send({ type: "jobChanged", application: "7" });
      await give(guest, await callTo(guest, "getJob", count), fitting(change));
    };
    await next({}, 2);
    await shown((one) => one.job?.fit?.language === "en");
    job.pick({ cv: "2" });
    job.pick({ language: "ar" });
    await next({ gaps: ["None"] }, 3);
    const same = await shown((one) => one.job?.fit?.gaps.length === 1);
    assert.deepEqual(same.picked, { cv: "2", language: "ar" });
    await next({ proposed: "3" }, 4);
    assert.deepEqual((await shown((one) => one.job?.fit?.proposed === "3")).picked, {});
  });
});

void test("a job without a CV to choose is read again with the computer's list", LIMIT, () => {
  const none = { proposed: "1", removed: "Shop", reasons: [], strengths: [], gaps: [] };
  const cv = { id: "2", name: "Books", language: "en", title: "" };
  const fitting = (cvs: readonly (typeof cv)[]) => ({
    ...JOB,
    fit: { ...none, language: "en", cvs },
  });
  return opened(async ({ guest, shown }) => {
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 2), fitting([]));
    await shown((one) => one.job?.fit?.cvs.length === 0);
    await guest.end.send(needs());
    await give(guest, await callTo(guest, "getJob", 3), fitting([cv]));
    await shown((one) => one.job?.fit?.cvs.length === 1);
    // With one to choose, it is read once the computer says that it changed.
    await guest.end.send(needs());
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 4), ANSWERED);
    await shown((one) => one.job?.busy === true);
    assert.equal(callsOf(guest, "getJob").length, 4);
  });
});

void test("an application the computer does not give is said to be missing", LIMIT, () =>
  opened(async ({ guest, shown }) => {
    await guest.end.send({ type: "jobChanged", application: "7" });
    await refuse(guest, await callTo(guest, "getJob", 2));
    const { job, old } = await shown((one) => one.missing);
    assert.deepEqual([job, old], [undefined, false]);
  }),
);

void test(
  "an application written by a newer computer asks for an update, and is not missing",
  LIMIT,
  () =>
    opened(async ({ at, guest, job }) => {
      await guest.end.send({ type: "jobChanged", application: "7" });
      const { id } = await callTo(guest, "getJob", 2);
      await guest.end.say({ type: "answer", id, done: true, value: { ...JOB, waits: "of later" } });
      await connection(at.link, "updatePhone");
      const { missing, old, job: before } = job.shown();
      assert.deepEqual([missing, old, before?.role], [false, true, JOB.role]);
      assert.deepEqual(at.clock.waiting, []);
      assert.equal(at.computer.calls, 1);
      // Once it is in front again it calls, as the person may have updated the app or the computer.
      at.link.front();
      await (await at.computer.guest(2)).end.allow(at.computer.place);
      await connection(at.link, "open");
    }),
);

void test("a read that nobody answered is made again when the computer is heard of", LIMIT, () =>
  opened(async ({ at, guest, shown }) => {
    await guest.end.send({ type: "jobChanged", application: "7" });
    await callTo(guest, "getJob", 2);
    at.clock.waiting.find(({ ms }) => ms === CALL_MS)?.run();
    await guest.end.send(needs());
    await give(guest, await callTo(guest, "getJob", 3), ANSWERED);
    await shown((one) => one.job?.busy === true);
  }),
);
