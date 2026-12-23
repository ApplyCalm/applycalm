// Where a helper stands in the feed, how long it worked and what it says (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { helperWorks } from "../../../src/renderer/workspace/live-helpers.ts";
import type { Helper } from "../../../src/shared/helpers.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

const helper = (second: number, change: Partial<Helper> = {}): Helper => ({
  id: 20 + second,
  run: 1,
  startedAt: at(second),
  workedFrom: at(second),
  endedAt: at(second + 5),
  task: "Check the gaps.",
  agent: null,
  asker: "agent",
  state: "finished",
  why: null,
  result: "One gap: no Rust.",
  ...change,
});
const said = (second: number) => ({ kind: "agent", text: "Words", at: at(second) }) as const;
const feedOf = (...given: Parameters<typeof view>) =>
  applicationOf(view(...given), WORDS, NOW).feed;

void test("a helper stands where it started, among its own run's words and the person's", () => {
  const feed = feedOf([run([said(5), said(20)], "ended", 1), run([said(25)], "ended", 2)], {
    helpers: [helper(10), helper(22), helper(30, { run: 2 })],
    wrote: [{ text: "Look at the skills too", sentAt: at(12) }],
  });
  assert.deepEqual(
    feed.slice(1).map((item) => (item.kind === "helper" ? item.id : item.kind)),
    ["run", "agent", 30, "person", "agent", 42, "run", "agent", 50],
  );
});

void test("a helper stands on the side of a clear it started on", () => {
  const job = view([run([said(5), said(20)])], { helpers: [helper(10), helper(14)] });
  const clears = [{ id: 1, at: at(12), run: 1, words: 1 }];
  assert.deepEqual(
    applicationOf({ ...job, clears }, WORDS, NOW)
      .feed.slice(1)
      .map((item) => (item.kind === "helper" ? item.id : item.kind)),
    ["run", "agent", 30, "cleared", 34, "agent"],
  );
});

void test("a helper the person asked says so, and one the agent asked does not", () => {
  const feed = feedOf([run([said(5)], "ended", 1)], {
    helpers: [helper(10), helper(20, { asker: "person" })],
  });
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "helper" ? [item.forPerson] : [])),
    [undefined, true],
  );
});

void test("a helper at work counts its seconds, and one that ended keeps how long it took", () => {
  const working = { state: "working", endedAt: null, result: null } as const;
  const feed = feedOf([run([], "working")], {
    working: true,
    helpers: [helper(10, working), helper(20)],
  });
  assert.deepEqual(feed.slice(2), [
    {
      kind: "helper",
      at: new Date(at(10)),
      id: 30,
      state: "working",
      seconds: 40,
      task: "Check the gaps.",
    },
    {
      kind: "helper",
      at: new Date(at(20)),
      id: 40,
      state: "finished",
      seconds: 5,
      task: "Check the gaps.",
      result: "One gap: no Rust.",
    },
  ]);
});

void test("a helper's length leaves out the wait for the person's yes, and one that never got it has none", () => {
  const feed = feedOf([run([], "working")], {
    helpers: [
      helper(10, { workedFrom: at(13) }),
      helper(20, { workedFrom: null, state: "turnEnded", result: null }),
    ],
  });
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "helper" ? [[item.at, item.seconds]] : [])),
    [
      [new Date(at(10)), 2],
      [new Date(at(20)), null],
    ],
  );
});

const works = (...states: Helper["state"][]) =>
  helperWorks({ helpers: states.map((state) => helper(10, { state })) });

void test("the page's clock runs for a helper at work, and not for one that waits or is over", () => {
  assert.equal(works("finished", "working"), true);
  assert.equal(works("asking", "finished"), false);
  assert.equal(works(), false);
});

void test("a helper the app closed on gives no length, as its end is the app's next start", () => {
  const [, , item] = feedOf([run([])], {
    helpers: [helper(10, { state: "appClosed", task: null, result: null })],
  });
  assert.deepEqual(item, {
    kind: "helper",
    at: new Date(at(10)),
    id: 30,
    state: "appClosed",
    seconds: null,
  });
});

void test("a helper of an earlier build whose end is not known gives no length", () => {
  const [, , item] = feedOf([run([])], {
    helpers: [helper(10, { state: "unknown", task: null, result: null })],
  });
  assert.deepEqual(item, {
    kind: "helper",
    at: new Date(at(10)),
    id: 30,
    state: "unknown",
    seconds: null,
  });
});

void test("a helper's row names the agent that did its work", () => {
  const agent = {
    cli: "claude",
    accountName: null,
    model: "claude/opus",
    effort: "high",
    serviceTier: null,
  } as const;
  const [, , item] = feedOf([run([])], { helpers: [helper(10, { agent })] });
  const { accountName: name, ...parts } = agent;
  assert.deepEqual(item?.kind === "helper" ? item.agent : undefined, { ...parts, name });
});

void test("a failed helper keeps why it failed", () => {
  const [, , item] = feedOf([run([])], {
    helpers: [helper(10, { state: "failed", why: "outOfTime", result: null })],
  });
  assert.equal(item?.kind === "helper" ? item.why : undefined, "outOfTime");
});

const ASKING = { state: "asking", endedAt: null, workedFrom: null, result: null } as const;
const waitingOf = (...given: Parameters<typeof view>) => {
  const { waiting, askedAt } = applicationOf(view(...given), WORDS, NOW);
  return [waiting, askedAt];
};

void test("a helper that waits for a yes is what the application waits on, from when it asked", () => {
  const helpers = [helper(10), helper(12, ASKING), helper(14, ASKING)];
  const asked = new Date(at(14));
  assert.deepEqual(waitingOf([run([], "working")], { helpers }), ["helper", asked]);
  assert.deepEqual(waitingOf([run([])], { helpers: [helper(10)] }), [undefined, undefined]);
  const site = {
    kind: "site",
    address: "https://kestrelmaps.example/",
    domain: "kestrelmaps.example",
  } as const;
  assert.equal(waitingOf([run([{ ...site, at: at(5) }])], { helpers })[0], "helper");
});

const sendsOf = (sends?: Helper["sends"]) => {
  const [, , item] = feedOf([run([], "working")], {
    helpers: [helper(10, { ...ASKING, ...(sends && { sends }) })],
  });
  return item?.kind === "helper" ? item.sends : undefined;
};

void test("a Codex helper that waits names the place it would tell, and one of another provider none", () => {
  assert.equal(sendsOf(), undefined);
  assert.deepEqual(sendsOf({ place: null }), { place: null });
  const elsewhere = { place: "https://llm.made-up.example", moved: true } as const;
  assert.deepEqual(sendsOf(elsewhere), elsewhere);
});
