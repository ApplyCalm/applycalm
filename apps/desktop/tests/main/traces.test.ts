// The traces for the person's own collector: off until there is an address, sent to it alone, and
// never in the way of the app when it is slow, gone, refuses or points elsewhere. Made-up data only.
import assert from "node:assert/strict";
import type { ServerResponse } from "node:http";
import { after, test } from "node:test";
import { Schema } from "effect";
import { traceKeeper } from "../../src/main/traces.ts";
import type { CollectorAnswer } from "../../src/shared/traces.ts";
import { accepts, type Received, startCollector } from "../collector.ts";

const LIMIT = { timeout: 20_000 };
const ABOUT = { version: "1.2.3", system: "linux" } as const;
const SOON = { everyMs: 1, pauseMs: 0, answerMs: 10_000 };
const EACH = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.optionalKey(Schema.String),
  name: Schema.String,
  startTimeUnixNano: Schema.String,
  endTimeUnixNano: Schema.String,
  attributes: Schema.Array(Schema.Struct({ key: Schema.String, value: Schema.Unknown })),
  events: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String }))),
  droppedEventsCount: Schema.optionalKey(Schema.Number),
  status: Schema.Struct({ code: Schema.Number }),
});
const parseSent = Schema.decodeUnknownSync(
  Schema.Struct({
    resourceSpans: Schema.Array(
      Schema.Struct({ scopeSpans: Schema.Array(Schema.Struct({ spans: Schema.Array(EACH) })) }),
    ),
  }),
);
const spansOf = (received: readonly Received[]) =>
  received.flatMap(({ body }) =>
    parseSent(JSON.parse(body)).resourceSpans.flatMap(({ scopeSpans }) =>
      scopeSpans.flatMap(({ spans }) => spans),
    ),
  );
const names = (received: readonly Received[]) => spansOf(received).map(({ name }) => name);
const has = (name: string) => (received: readonly Received[]) => names(received).includes(name);

async function collector(answer?: (response: ServerResponse) => void) {
  const made = await startCollector(answer);
  after(made.close);
  return made;
}

const turnOf = (traces: ReturnType<typeof traceKeeper>, cwd: string) => {
  const end = traces.turn(cwd, "agent.turn", "codex");
  assert.ok(end);
  return end;
};

void test("a turn goes with each call in it as a part of one trace", LIMIT, async () => {
  const { address, received, until } = await collector();
  const traces = traceKeeper(SOON);
  traces.sendTo(address, ABOUT);
  const end = turnOf(traces, "/made-up/one");
  const other = turnOf(traces, "/made-up/two");
  const began = traces.mark();
  traces.call("/made-up/one", { did: "openPage", came: "done", began });
  traces.call("/made-up/one", { did: "readProfile", came: "failed" });
  traces.call("/made-up/three", { did: "type", came: "done", began });
  end({ outcome: "completed" });
  other({ outcome: "failed", error: "usageLimit" });
  await until((sent) => names(sent).filter((name) => name === "agent.turn").length === 2);
  const spans = spansOf(received);
  const [turn, second] = spans.filter(({ name }) => name === "agent.turn");
  const [page, ...more] = spans.filter(({ name }) => name === "tool.openPage");
  assert.ok(turn && second && page);
  assert.deepEqual(more, []);
  assert.equal(names(received).includes("tool.type"), false);
  assert.deepEqual([page.traceId, page.parentSpanId], [turn.traceId, turn.spanId]);
  assert.notEqual(second.traceId, turn.traceId);
  assert.match(turn.traceId, /^[0-9a-f]{32}$/u);
  assert.match(turn.spanId, /^[0-9a-f]{16}$/u);
  assert.ok(BigInt(page.endTimeUnixNano) >= BigInt(page.startTimeUnixNano));
  assert.deepEqual(
    turn.events?.map(({ name }) => name),
    ["tool.readProfile"],
  );
  assert.deepEqual([turn.status.code, second.status.code], [1, 2]);
  assert.deepEqual(turn.attributes.at(-1), { key: "applycalm.calls", value: { intValue: "2" } });
  assert.equal(turn.droppedEventsCount, undefined, "a call told as a step of its own is not lost");
  const [first] = received;
  assert.equal(first?.method, "POST");
  assert.equal(first?.path, "/v1/traces");
  assert.equal(first?.headers["content-type"], "application/json");
  assert.equal(first?.headers["user-agent"], undefined);
});

void test("a step lasts from the start of its work", LIMIT, async (t) => {
  const { address, received, until } = await collector();
  let tick = 1000;
  t.mock.method(performance, "now", () => tick);
  const traces = traceKeeper({ ...SOON, now: () => 0 });
  traces.sendTo(address, ABOUT);
  // The first of the work holds up all else, as a read of the database does.
  await traces.timed("page.job:get", "app", () => {
    tick += 240;
    return Promise.resolve();
  });
  await until(has("page.job:get"));
  const [span] = spansOf(received);
  assert.ok(span);
  assert.equal(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano), 240_000_000n);
});

void test("a turn says how many calls it had no room for, and no more", LIMIT, async () => {
  const { address, received, until } = await collector();
  const traces = traceKeeper(SOON);
  traces.sendTo(address, ABOUT);
  const end = turnOf(traces, "/made-up/long");
  traces.call("/made-up/long", { did: "openPage", came: "done", began: traces.mark() });
  for (let call = 0; call < 502; call += 1)
    traces.call("/made-up/long", { did: "readProfile", came: "done" });
  end({ outcome: "completed" });
  await until(has("agent.turn"));
  const turn = spansOf(received).find(({ name }) => name === "agent.turn");
  assert.deepEqual([turn?.events?.length, turn?.droppedEventsCount], [500, 2]);
});

void test(
  "a turn at work as the address goes is forgotten, and stays out of the next",
  LIMIT,
  async (t) => {
    const { address, received, until } = await collector();
    const traces = traceKeeper(SOON);
    traces.sendTo(address, ABOUT);
    const end = turnOf(traces, "/made-up/old");
    traces.sendTo("", ABOUT);
    const clock = t.mock.method(Date, "now");
    traces.call("/made-up/old", { did: "readProfile", came: "done" });
    assert.equal(clock.mock.callCount(), 0, "a call was noted with no address");
    traces.sendTo(address, ABOUT);
    traces.call("/made-up/old", { did: "openPage", came: "done", began: traces.mark() });
    end({ outcome: "completed" });
    await traces.timed("page.job:get", "app", () => Promise.resolve());
    await until(has("page.job:get"));
    assert.deepEqual(names(received), ["page.job:get"]);
  },
);

void test(
  "once the app quits nothing more goes, whatever still ends or is saved",
  LIMIT,
  async () => {
    const { address, received, until } = await collector();
    const traces = traceKeeper(SOON);
    traces.sendTo(address, ABOUT);
    const end = turnOf(traces, "/made-up/one");
    await traces.timed("page.job:start", "app", () => Promise.resolve());
    traces.quit();
    end({ outcome: "stopped" });
    traces.sendTo(address, ABOUT);
    await traces.timed("page.job:stop", "app", () => Promise.resolve());
    const later = traceKeeper(SOON);
    later.sendTo(address, ABOUT);
    await later.timed("page.job:get", "app", () => Promise.resolve());
    await until(has("page.job:get"));
    assert.deepEqual(names(received), ["page.job:get"]);
  },
);

void test(
  "nothing is kept or sent without an address, and a new one gets nothing from before it",
  LIMIT,
  async () => {
    const [one, two] = [await collector(), await collector()];
    const traces = traceKeeper({ ...SOON, everyMs: 5 });
    assert.equal(traces.turn("/made-up/before", "agent.turn", "codex"), undefined);
    assert.equal(await traces.timed("page.job:get", "app", () => Promise.resolve(7)), 7);
    traces.sendTo(one.address, ABOUT);
    const across = turnOf(traces, "/made-up/across");
    await traces.timed("page.job:start", "app", () => Promise.resolve());
    // Told in the same moment, so the step above is still waiting to go.
    traces.sendTo(two.address, ABOUT);
    across({ outcome: "completed" });
    await traces.timed("page.job:stop", "app", () => Promise.resolve());
    await two.until(has("page.job:stop"));
    assert.deepEqual(names(two.received), ["page.job:stop"]);
    traces.sendTo("", ABOUT);
    assert.equal(traces.turn("/made-up/after", "agent.turn", "codex"), undefined);
    assert.deepEqual(one.received, []);
  },
);

void test(
  "a request of the page keeps its answer and its failure, and only a kind of it goes",
  LIMIT,
  async () => {
    const { address, received, until } = await collector();
    const traces = traceKeeper(SOON);
    traces.sendTo(address, ABOUT);
    const failure = new Error("Nadia Farouk could not be read");
    await assert.rejects(
      traces.timed("page.profile:get", "phone", () => Promise.reject(failure)),
      failure,
    );
    await until(has("page.profile:get"));
    const [span] = spansOf(received);
    assert.deepEqual(span?.attributes, [
      { key: "applycalm.by", value: { stringValue: "phone" } },
      { key: "error.type", value: { stringValue: "other" } },
    ]);
    assert.equal(span.status.code, 2);
    assert.equal(
      received.some(({ body }) => body.includes("Nadia")),
      false,
    );
  },
);

void test("a collector that points elsewhere is not followed", LIMIT, async () => {
  const other = await collector();
  for (const status of [301, 302, 307, 308]) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
    const moved = await collector((response) =>
      response.writeHead(status, { location: other.address }).end(),
    );
    const heard = Promise.withResolvers<CollectorAnswer>();
    const traces = traceKeeper({ ...SOON, answered: heard.resolve });
    traces.sendTo(moved.address, ABOUT);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
    await traces.timed("page.job:get", "app", () => Promise.resolve());
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
    assert.deepEqual(await heard.promise, { kind: "rejected", status });
    traces.sendTo("", ABOUT);
  }
  assert.deepEqual(other.received, []);
});

void test(
  "a collector that refuses is left alone for a while, and what waited is dropped",
  LIMIT,
  async () => {
    let refuses = true;
    const { address, received, until } = await collector((response) =>
      refuses ? response.writeHead(503).end() : accepts(response),
    );
    let now = 0;
    const refused = Promise.withResolvers<void>();
    const answered = () => refused.resolve();
    const traces = traceKeeper({ ...SOON, pauseMs: 60_000, now: () => now, answered });
    traces.sendTo(address, ABOUT);
    await traces.timed("page.job:start", "app", () => Promise.resolve());
    await refused.promise;
    refuses = false;
    await traces.timed("page.job:stop", "app", () => Promise.resolve());
    now = 60_001;
    await traces.timed("page.job:get", "app", () => Promise.resolve());
    await until(has("page.job:get"));
    assert.deepEqual(names(received), ["page.job:start", "page.job:get"]);
  },
);

void test(
  "a slow collector gets one request at a time, and holds up neither the app nor its memory",
  LIMIT,
  async () => {
    const held: ServerResponse[] = [];
    let holds = true;
    const { address, received, until } = await collector((response) => {
      if (holds) held.push(response);
      else accepts(response);
    });
    const traces = traceKeeper(SOON);
    traces.sendTo(address, ABOUT);
    await traces.timed("page.job:start", "app", () => Promise.resolve());
    await until((sent) => sent.length === 1);
    const many = Array.from({ length: 5000 }, () =>
      traces.timed("posting.check", "itself", () => Promise.resolve()),
    );
    await Promise.all(many);
    assert.equal(received.length, 1);
    holds = false;
    for (const response of held) accepts(response);
    await until((sent) => names(sent).length === 1 + 2048);
    await traces.timed("page.job:stop", "app", () => Promise.resolve());
    await until(has("page.job:stop"));
    assert.equal(names(received).length, 1 + 2048 + 1);
  },
);

void test("a collector that is gone, or answers nothing, is given up", LIMIT, async () => {
  const gone = await startCollector();
  await gone.close();
  const silent = await collector(() => {});
  for (const [address, answerMs] of [
    [gone.address, 10_000],
    [silent.address, 20],
  ] as const) {
    const heard = Promise.withResolvers<string>();
    const traces = traceKeeper({ ...SOON, answerMs, answered: ({ kind }) => heard.resolve(kind) });
    traces.sendTo(address, ABOUT);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
    assert.equal(await traces.timed("page.job:get", "app", () => Promise.resolve(1)), 1);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
    assert.equal(await heard.promise, address === gone.address ? "unreachable" : "timedOut");
    traces.sendTo("", ABOUT);
  }
});
