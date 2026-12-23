// Where the feed shows each message: before the run that read it, where a run at work read it, or
// at the end with its mark until a run takes it (docs/T3_FEATURES.md §3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { joinsOf } from "../../../src/renderer/workspace/feed-parts.ts";
import type { JobView } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

type Message = JobView["messages"][number];
const wrote = (text: string, second: number, more: Partial<Message> = {}): Message => ({
  text,
  sentAt: at(second),
  pictures: [],
  ...more,
});
/** The feed's runs and messages in order, a queued message with a mark before it. */
const feedOf = (runs: JobView["runs"], messages: readonly Message[]) =>
  applicationOf({ ...view(runs), messages: [...messages] }, WORDS, NOW).feed;
const orderOf = (runs: JobView["runs"], messages: readonly Message[]) =>
  // The feed opens with the job link the person pasted.
  feedOf(runs, messages)
    .slice(1)
    .flatMap((item) => {
      if (item.kind === "run") return ["run"];
      if (item.kind !== "person") return [];
      return [item.queued === undefined ? item.text : `queued ${item.text}`];
    });
const later = (id: number, second: number) => ({
  ...run([], "working", id),
  startedAt: at(second),
});

void test("a queued message stands at the feed's end with what names it", () => {
  const messages = [wrote("Shorter, please.", 5, { queued: 3 })];
  assert.deepEqual(orderOf([run([], "working")], messages), ["run", "queued Shorter, please."]);
  const last = feedOf([run([], "working")], messages).at(-1);
  assert.deepEqual(last?.kind === "person" ? last.queued : undefined, {
    message: 3,
    sentAt: at(5),
  });
});

void test("a message stands before the run that read it, though it was sent during the one before", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 2 }),
    wrote("And in Lisbon.", 45, { queued: 4 }),
  ];
  assert.deepEqual(orderOf([run([]), later(2, 42)], messages), [
    "run",
    "Shorter, please.",
    "run",
    "queued And in Lisbon.",
  ]);
});

void test("a queued message on its way into the run at work says so, and the others do not", () => {
  const messages = [wrote("One.", 5, { queued: 3 }), wrote("Two.", 6, { queued: 4 })];
  const job = { ...view([run([], "working")]), messages, steering: [4] };
  const queued = applicationOf(job, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "person" && item.queued ? [item.queued.steering] : [],
  );
  assert.deepEqual(queued, [undefined, true]);
});

void test("a message the run at work read stands where the run read it, with its mark, and joins none", () => {
  const messages = [
    wrote("One.", 5, { run: 1, steeredAt: at(9) }),
    wrote("Two.", 6, { run: 1, steeredAt: at(9) }),
  ];
  const feed = feedOf([run([], "working")], messages);
  const steered = feed.flatMap((item) => (item.kind === "person" ? [item.steered] : []));
  assert.deepEqual(steered.slice(-2), [true, true]);
  assert.equal(joinsOf(feed).size, 0);
});

void test("a queued message joins no message around it", () => {
  const messages = [wrote("One.", 5, { queued: 3 }), wrote("Two.", 6, { queued: 4 })];
  const feed = feedOf([run([], "working")], messages);
  assert.equal(joinsOf(feed).size, 0);
});

void test("a clear stands between the message read before it and what came after, with the queued last", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 1 }),
    wrote("And in Lisbon.", 45, { run: 2 }),
    wrote("One more thing.", 50, { queued: 4 }),
  ];
  const job = { ...view([run([]), later(2, 46)]), messages, clears: [at(44), at(48)] };
  const { feed } = applicationOf(job, WORDS, NOW);
  assert.deepEqual(
    feed.slice(1).map((item) => (item.kind === "person" ? item.text : item.kind)),
    ["Shorter, please.", "run", "cleared", "And in Lisbon.", "run", "cleared", "One more thing."],
  );
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "cleared" ? [item.at.toISOString()] : [])),
    [at(44), at(48)],
  );
});
