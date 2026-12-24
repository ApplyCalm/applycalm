// An application open on the phone: what it shows, and what became of each press on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { commenting, isKept, keeping, NEW_REVIEW, sending } from "../../src/jobs/cv-review.ts";
import type { Press } from "../../src/jobs/press.ts";
import { CALL_MS } from "../../src/link/calls.ts";
import { connection, LIMIT, needs, nextCall } from "../link/phone-here.ts";
import { ANSWER, ANSWERED, callsOf, callTo, give, JOB, opened, refuse } from "./open-here.ts";

void test("the application is read again each time the computer says it changed", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    assert.deepEqual(job.shown(), {
      job: JOB,
      old: false,
      missing: false,
      sending: undefined,
      told: undefined,
      picked: {},
      review: NEW_REVIEW,
    });
    await guest.end.send({ type: "jobChanged", application: "8" });
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 2), ANSWERED);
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
    const site = { address: "https://jobs.example/7", domain: "jobs.example", asked: "now" };
    const next = { ...ANSWERED, busy: false, turn: null, waits: "site", site } as const;
    await give(guest, await callTo(guest, "getJob", 2), next);
    const { told, job: now } = await shown((one) => one.sending === undefined);
    assert.deepEqual([told, now?.site], ["changed", site]);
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

const APPROVAL = {
  name: "approveCv",
  input: { application: "7", revision: "a", kept: [], own: true },
} as const satisfies Press;
const COMMENTS = {
  name: "askCvChanges",
  input: {
    application: "7",
    revision: "a",
    comments: [{ index: 0, text: "Shorter." }],
    dropped: [1],
  },
} as const satisfies Press;
const CHANGES = { revision: "a", language: "en", sections: [], off: [] };

for (const [press, answer, now, told] of [
  [APPROVAL, true, ANSWERED, undefined],
  [APPROVAL, "changed", JOB, "cvChanged"],
  [APPROVAL, "notWaiting", ANSWERED, "changed"],
  [APPROVAL, "agentAtWork", { ...JOB, cvChanges: CHANGES }, "cvAtWork"],
  [COMMENTS, true, ANSWERED, undefined],
  // The computer answers comments with false for both reasons.
  [COMMENTS, false, JOB, "cvChanged"],
  [COMMENTS, false, { ...JOB, cvChanges: CHANGES }, "cvAtWork"],
  [
    COMMENTS,
    false,
    { ...JOB, cvChanges: { ...CHANGES, comments: COMMENTS.input.comments } },
    "cvAtWork",
  ],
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
      // It answers after all, and that ends nothing else.
      await give(guest, call);
      await guest.end.send(needs());
      await guest.end.send({ type: "jobChanged", application: "7" });
      await give(guest, await callTo(guest, "getJob", 3), ANSWERED);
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
    await give(guest, await callTo(guest, "getJob", 2), JOB);
    await shown((one) => one.told === "cvChanged");
    job.heard();
    assert.equal(job.shown().told, undefined);
  }),
);

void test("a job the person skipped is said to be skipped", LIMIT, () =>
  opened(async ({ guest, job, shown }) => {
    void job.press({ name: "skipJob", input: "7" });
    await give(guest, await callTo(guest, "skipJob"));
    await give(guest, await callTo(guest, "getJob", 2), { ...JOB, waits: null, questions: [] });
    assert.equal((await shown((one) => one.sending === undefined)).told, "skipped");
  }),
);

const line = (index: number) => ({ text: "Ran the shop.", change: { index, sources: [] } });
const OFFERED = {
  ...CHANGES,
  proposal: 1,
  sections: [{ heading: "Experience", lines: [line(0), line(1)] }],
};
const REVIEWING = { ...JOB, waits: "cvChanges", questions: [], cvChanges: OFFERED } as const;
const reviewed = (body: Parameters<typeof opened>[0], job: PhoneJob = REVIEWING) =>
  opened(async (open) => {
    await open.guest.end.send({ type: "jobChanged", application: "7" });
    await give(open.guest, await callTo(open.guest, "getJob", 2), job);
    await open.shown((one) => one.job?.cvChanges !== null);
    await body(open);
  });
const WRITTEN = commenting(keeping(NEW_REVIEW, 1, false), 0, "Shorter.");

void test(
  "what the person set on the CV's changes stays until the agent proposes others",
  LIMIT,
  () =>
    reviewed(async ({ guest, job, shown }) => {
      job.move(keeping(job.shown().review, 1, false));
      job.set(commenting(job.shown().review, 0, "Shorter."));
      const next = async (cvChanges: PhoneJob["cvChanges"], count: number) => {
        await guest.end.send({ type: "jobChanged", application: "7" });
        await give(guest, await callTo(guest, "getJob", count), { ...REVIEWING, cvChanges });
        return shown((one) => one.job?.cvChanges?.revision === cvChanges?.revision);
      };
      const corrected = await next({ ...OFFERED, revision: "b" }, 3);
      assert.deepEqual(corrected.review, WRITTEN);
      const another = await next({ ...OFFERED, revision: "c", proposal: 2 }, 4);
      assert.deepEqual(another.review, NEW_REVIEW);
      // The computer hears of a switch only while it holds comments.
      assert.deepEqual(callsOf(guest, "keepCvSwitches"), []);
    }),
);

// Taken, they leave their fields and stay to be read under their changes.
for (const [took, kept] of [
  [true, { ...NEW_REVIEW, sent: COMMENTS.input.comments }],
  [false, WRITTEN],
] as const)
  void test(
    `comments the computer answered ${took} are ${took ? "shown as sent" : "still to send"}`,
    LIMIT,
    () =>
      reviewed(async ({ guest, job, shown }) => {
        job.set(WRITTEN);
        void job.press(COMMENTS);
        await give(guest, await callTo(guest, "askCvChanges"), took);
        await give(guest, await callTo(guest, "getJob", 3), REVIEWING);
        assert.deepEqual((await shown((one) => one.sending === undefined)).review, kept);
      }),
  );

for (const [held, told, kept] of [
  [COMMENTS.input.comments, "answered", { ...NEW_REVIEW, sent: COMMENTS.input.comments }],
  [[{ index: 0, text: "From before." }], "notArrived", WRITTEN],
] as const)
  void test(
    `comments without an answer are told as ${told} by what the computer holds`,
    LIMIT,
    () =>
      reviewed(async ({ at, guest, job, shown }) => {
        job.set(WRITTEN);
        void job.press(COMMENTS);
        await callTo(guest, "askCvChanges");
        at.clock.waiting.find(({ ms }) => ms === CALL_MS)?.run();
        const cvChanges = { ...OFFERED, asked: true as const, comments: held };
        await give(guest, await callTo(guest, "getJob", 3), { ...REVIEWING, cvChanges });
        const after = await shown((one) => one.sending === undefined);
        assert.deepEqual([after.told, after.review], [told, kept]);
      }),
  );

void test(
  "the way back from the person's own file holds after the comments are sent",
  LIMIT,
  () => {
    const original = { name: "cv.pdf", goes: false, hasText: true };
    const changes = { ...OFFERED, original };
    return reviewed(
      async ({ guest, job, shown }) => {
        job.set(sending(changes, commenting(NEW_REVIEW, 0, "Shorter."), true));
        void job.press(COMMENTS);
        await give(guest, await callTo(guest, "askCvChanges"), true);
        const cvChanges = { ...changes, asked: true as const, off: [0, 1] };
        await give(guest, await callTo(guest, "getJob", 3), { ...REVIEWING, cvChanges });
        const { review } = await shown((one) => one.sending === undefined);
        const back = sending(cvChanges, review, false);
        assert.deepEqual(
          [0, 1].map((index) => [isKept(cvChanges, review, index), isKept(cvChanges, back, index)]),
          [
            [false, true],
            [false, true],
          ],
        );
      },
      { ...REVIEWING, cvChanges: changes },
    );
  },
);

for (const [arrived, off, told] of [
  [true, [1], undefined],
  [false, [], "notTaken"],
] as const)
  void test(
    `a switch moved while comments wait ${arrived ? "goes to" : "is refused by"} the computer`,
    LIMIT,
    () =>
      reviewed(
        async ({ guest, job, shown }) => {
          job.move(keeping(job.shown().review, 1, false));
          const call = await callTo(guest, "keepCvSwitches");
          assert.deepEqual(call.input, { application: "7", revision: "a", dropped: [1] });
          await (arrived ? give(guest, call) : refuse(guest, call));
          const cvChanges = { ...OFFERED, asked: true as const, off };
          await give(guest, await callTo(guest, "getJob", 3), { ...REVIEWING, cvChanges });
          const after = await shown((one) => one.sending === undefined);
          // The card then shows the switches as the computer holds them.
          assert.deepEqual([after.told, after.review], [told, NEW_REVIEW]);
        },
        { ...REVIEWING, cvChanges: { ...OFFERED, asked: true } },
      ),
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
