// The CV's changes on the phone: what the person set on them stays or goes by what the computer holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import {
  commenting,
  commentsPress,
  isKept,
  keeping,
  NEW_REVIEW,
  sending,
} from "../../src/jobs/cv-review.ts";
import { CALL_MS } from "../../src/link/calls.ts";
import { LIMIT } from "../link/phone-here.ts";
import { callsOf, callTo, CHANGES, COMMENTS, give, JOB, opened, refuse } from "./open-here.ts";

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

const HELD = COMMENTS.input.comments;
const TAKEN = { ...NEW_REVIEW, sent: HELD };
const holding = (comments: typeof HELD | readonly [], off: readonly number[]) => ({
  ...REVIEWING,
  cvChanges: { ...OFFERED, asked: true as const, comments, off },
});

for (const [what, held, off, told, kept] of [
  ["them", HELD, [1], "answered", TAKEN],
  ["others", [{ index: 0, text: "From before." }], [1], "notArrived", WRITTEN],
  // The same words from the computer's own page come with the switches as they stand there.
  ["them with other switches", HELD, [], "notArrived", WRITTEN],
] as const)
  void test(
    `comments without an answer are told as ${told} when the computer holds ${what}`,
    LIMIT,
    () =>
      reviewed(async ({ at, guest, job, shown }) => {
        job.set(WRITTEN);
        void job.press(COMMENTS);
        await callTo(guest, "askCvChanges");
        at.clock.waiting.find(({ ms }) => ms === CALL_MS)?.run();
        const cvChanges = { ...OFFERED, asked: true as const, comments: held, off };
        await give(guest, await callTo(guest, "getJob", 3), { ...REVIEWING, cvChanges });
        const after = await shown((one) => one.sending === undefined);
        assert.deepEqual([after.told, after.review], [told, kept]);
      }),
  );

for (const [answer, told] of [
  [false, "cvAtWork"],
  ["refused", "notTaken"],
] as const)
  void test(
    `comments the computer did not take stay to send, ${told}, though it holds the same ones`,
    LIMIT,
    () =>
      reviewed(async ({ guest, job, shown }) => {
        job.set(WRITTEN);
        void job.press(COMMENTS);
        const call = await callTo(guest, "askCvChanges");
        await (answer === false ? give(guest, call, answer) : refuse(guest, call));
        await give(guest, await callTo(guest, "getJob", 3), holding(HELD, [1]));
        const after = await shown((one) => one.sending === undefined);
        assert.deepEqual([after.told, after.review], [told, WRITTEN]);
      }),
  );

void test("comments that come after the phone missed them leave their fields", LIMIT, () =>
  reviewed(async ({ at, guest, job, shown }) => {
    job.set(WRITTEN);
    void job.press(COMMENTS);
    await callTo(guest, "askCvChanges");
    at.clock.waiting.find(({ ms }) => ms === CALL_MS)?.run();
    await give(guest, await callTo(guest, "getJob", 3), REVIEWING);
    const missed = await shown((one) => one.told === "notArrived");
    assert.deepEqual(missed.review, WRITTEN);
    // What the person writes meanwhile is still to send, and a later read counts nothing twice.
    job.set(commenting(missed.review, 1, "Name the city."));
    for (const count of [4, 5]) {
      await guest.end.send({ type: "jobChanged", application: "7" });
      await give(guest, await callTo(guest, "getJob", count), {
        ...holding(HELD, [1]),
        turn: count,
      });
      const { told, review } = await shown((one) => one.job?.turn === count);
      const left = new Map([[1, "Name the city."]]);
      assert.deepEqual([told, review], ["answered", { ...TAKEN, comments: left }]);
    }
  }),
);

void test("the way back drops the switches from before the computer moved one", LIMIT, () => {
  const original = { name: "cv.pdf", goes: false, hasText: true };
  const changes = { ...OFFERED, original, asked: true as const };
  const now = (off: readonly number[]) => ({ ...REVIEWING, cvChanges: { ...changes, off } });
  return reviewed(async ({ guest, job, shown }) => {
    job.move(sending(changes, job.shown().review, true));
    await give(guest, await callTo(guest, "keepCvSwitches"));
    await give(guest, await callTo(guest, "getJob", 3), now([0, 1]));
    const { review } = await shown((one) => one.sending === undefined);
    assert.deepEqual(
      review.before,
      new Map([
        [0, true],
        [1, true],
      ]),
    );
    await guest.end.send({ type: "jobChanged", application: "7" });
    await give(guest, await callTo(guest, "getJob", 4), now([1]));
    const moved = await shown((one) => one.job?.cvChanges?.off.length === 1);
    const back = sending({ ...changes, off: [1] }, moved.review, false);
    const kept = [0, 1].map((index) => isKept({ ...changes, off: [1] }, back, index));
    assert.deepEqual(kept, [true, false]);
  }, now([]));
});

void test("the way back stays while only the phone has moved the switches", LIMIT, () => {
  const original = { name: "cv.pdf", goes: false, hasText: true };
  const changes = { ...OFFERED, original };
  return reviewed(
    async ({ guest, job, shown }) => {
      job.move(sending(changes, job.shown().review, true));
      const { review } = job.shown();
      await guest.end.send({ type: "jobChanged", application: "7" });
      const cvChanges = { ...changes, revision: "b" };
      await give(guest, await callTo(guest, "getJob", 3), { ...REVIEWING, cvChanges });
      const after = await shown((one) => one.job?.cvChanges?.revision === "b");
      assert.deepEqual(after.review, review);
    },
    { ...REVIEWING, cvChanges: changes },
  );
});

void test(
  "the way back from the person's own file holds after the comments are sent",
  LIMIT,
  () => {
    const original = { name: "cv.pdf", goes: false, hasText: true };
    const changes = { ...OFFERED, original };
    return reviewed(
      async ({ guest, job, shown }) => {
        job.set(sending(changes, commenting(NEW_REVIEW, 0, "Shorter."), true));
        void job.press(commentsPress("7", changes, job.shown().review));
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
