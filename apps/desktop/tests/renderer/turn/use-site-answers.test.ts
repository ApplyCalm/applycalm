// What Your turn says of an answer: only what the application kept, and what follows a yes. Made-up
// data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answered, followsNow, saidOf } from "../../../src/renderer/turn/use-site-answers.ts";
import type { FeedEvent, JobView } from "../../../src/shared/job.ts";
import { at, run, view } from "../workspace/fill-view.ts";

const HOST = "jobs.kestrel.example";
const ask = { kind: "site", address: `https://${HOST}/7`, domain: HOST, at: at(5) } as const;
const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(6) };
const ANSWER = { application: "7", domain: HOST, asked: at(5), confirmed: true };

const noAnswer = () => Promise.reject(new Error("no answer"));

const after = (events: readonly FeedEvent[], more: Partial<JobView> = {}) =>
  answered(
    {
      answerSite: () => Promise.resolve(),
      getJob: () =>
        Promise.resolve({
          ...view([run([...events])], { fillDue: false, turnDue: false }),
          ...more,
        }),
    },
    ANSWER,
  );

void test("a yes says what follows it, and nothing that does not", async () => {
  assert.deepEqual(await after([ask, yes], { goingOn: true }), { how: "yes", next: "goesOn" });
  assert.deepEqual(await after([ask, yes], { goingOn: true, waitsInLine: true }), {
    how: "yes",
    next: "waits",
  });
  assert.deepEqual(await after([ask, yes], { working: true }), { how: "yes", next: "goesOn" });
  assert.deepEqual(await after([ask, yes]), { how: "yes", next: "nothing" });
  // The form was filled before, and no turn starts for a yes that is given again.
  assert.deepEqual(await after([{ ...ask, again: true }, yes]), { how: "yes", next: "form" });
  assert.deepEqual(await after([ask]), { how: "none" });
});

void test("an answer that was sent is not called unsaved as the read after it fails", async () => {
  const sent = { answerSite: () => Promise.resolve(), getJob: noAnswer };
  assert.deepEqual(await answered(sent, ANSWER), { how: "unread" });
  assert.deepEqual(await answered({ ...sent, answerSite: noAnswer }, ANSWER), { how: "failed" });
});

void test("one that came into the line since goes on when its turn comes", () => {
  const line = { entries: [{ application: "7" }] };
  assert.equal(followsNow("goesOn", "7", line), "waits");
  assert.equal(followsNow("goesOn", "8", line), "goesOn");
  assert.equal(followsNow("form", "7", undefined), "form");
});

void test("a no on a job board's own card turns down no employer", () => {
  const row = {
    id: "7",
    waiting: "site",
    role: "Map Designer",
    company: "Kestrel Maps",
    status: "needsYou",
    changed: new Date("2026-12-28T10:00:00.000Z"),
  } as const;
  const no = { row, came: { how: "no" } } as const;
  const own = saidOf([{ ...no, card: true }]);
  assert.deepEqual([own.no, own.answered], [[], [row]]);
  const plain = saidOf([{ ...no, card: false }]);
  assert.deepEqual([plain.no, plain.answered], [[row], []]);
  assert.deepEqual(saidOf([{ row, came: { how: "none" }, card: true }]).failed, [row]);
});
