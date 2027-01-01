// Each turn of an agent in the traces: which provider worked, how long and how it ended, and none
// of what it was told, said or was refused with. Made-up data only.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Harness, HarnessTurn } from "@applycalm/harness-bridge/harness";
import { CodexTurnFailed } from "@applycalm/harness-bridge/codex/turn-failure";
import { Deferred, Effect, Exit, Fiber, Schema } from "effect";
import { traceKeeper } from "../../src/main/traces.ts";
import { tracing } from "../../src/main/traced-turns.ts";
import { type Received, startCollector } from "../collector.ts";

const LIMIT = { timeout: 20_000 };
const MARK = "Marigold";
const TURN = {
  cwd: `/made-up/${MARK}`,
  prompt: MARK,
  compactPrompt: MARK,
  task: MARK,
  server: { url: `http://127.0.0.1:9/${MARK}`, authorization: MARK, toolTimeoutSec: 60 },
};
const SEARCH = {
  cwd: TURN.cwd,
  prompt: MARK,
  compactPrompt: MARK,
  task: MARK,
  found: async () => {},
};
const Sent = Schema.Struct({
  resourceSpans: Schema.Array(
    Schema.Struct({
      scopeSpans: Schema.Array(
        Schema.Struct({
          spans: Schema.Array(
            Schema.Struct({
              name: Schema.String,
              attributes: Schema.Array(
                Schema.Struct({
                  key: Schema.String,
                  value: Schema.Struct({
                    stringValue: Schema.optionalKey(Schema.String),
                    intValue: Schema.optionalKey(Schema.String),
                  }),
                }),
              ),
            }),
          ),
        }),
      ),
    }),
  ),
});
/** Each step on one line, such as `agent.turn codex completed`. */
const lines = (received: readonly Received[]) =>
  received.flatMap(({ body }) =>
    Schema.decodeUnknownSync(Sent)(JSON.parse(body)).resourceSpans.flatMap(({ scopeSpans }) =>
      scopeSpans.flatMap(({ spans }) =>
        spans.map(({ name, attributes }) =>
          [name, ...attributes.map(({ value }) => value.stringValue ?? value.intValue)].join(" "),
        ),
      ),
    ),
  );

async function traced(run: () => Effect.Effect<string, unknown>) {
  const { address, received, until, close } = await startCollector();
  after(close);
  const traces = traceKeeper({ everyMs: 1 });
  const made: Harness<unknown> = { runTurn: run, runSearch: run };
  const harness = tracing(() => made, traces);
  const on = () => traces.sendTo(address, { version: "1.2.3", system: "darwin" });
  return {
    harness,
    on,
    until: (line: string, times = 1) =>
      until((sent) => lines(sent).filter((one) => one === line).length >= times),
    received,
  };
}

void test("a turn tells its provider and how it ended, and answers as it did", LIMIT, async () => {
  const ends = ["completed", "interrupted", "failed", `${MARK} said no`];
  const { harness, on, until, received } = await traced(() => Effect.succeed(ends.shift() ?? ""));
  on();
  const claude = harness(undefined, false, { cliModel: "claude/sample" });
  assert.equal(await Effect.runPromise(claude.runTurn(TURN)), "completed");
  await until("agent.turn claude completed");
  assert.equal(await Effect.runPromise(claude.runSearch(SEARCH)), "interrupted");
  await until("agent.search claude stopped");
  const codex = harness(undefined, false, undefined);
  for (const end of ["failed", `${MARK} said no`]) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one turn after another
    assert.equal(await Effect.runPromise(codex.runTurn(TURN)), end);
  }
  await until("agent.turn codex failed other", 2);
  assert.equal(
    received.some(({ body }) => body.includes(MARK)),
    false,
  );
});

void test(
  "a turn that fails or is stopped tells the kind alone, and fails as it did",
  LIMIT,
  async () => {
    const failure = new CodexTurnFailed({ message: MARK, limit: { resetsAt: MARK } });
    const fails = await traced(() => Effect.fail(failure));
    fails.on();
    const exit = await Effect.runPromiseExit(fails.harness(undefined).runTurn(TURN));
    assert.deepEqual(exit, Exit.fail(failure));
    await fails.until("agent.turn codex failed usageLimit");
    assert.equal(
      fails.received.some(({ body }) => body.includes(MARK)),
      false,
    );

    const over = Effect.runSync(Deferred.make<string>());
    const waits = await traced(() => Deferred.await(over));
    waits.on();
    const turn = Effect.runFork(waits.harness(undefined).runTurn(TURN));
    await Effect.runPromise(Fiber.interrupt(turn));
    await waits.until("agent.turn codex stopped");

    const broken = await traced(() => Effect.die(new TypeError(MARK)));
    broken.on();
    await assert.rejects(Effect.runPromise(broken.harness(undefined).runTurn(TURN)), TypeError);
    await broken.until("agent.turn codex failed TypeError");
  },
);

void test("a turn is told once, and what it is given goes on as it came", LIMIT, async () => {
  const { address, received, until, close } = await startCollector();
  after(close);
  const traces = traceKeeper({ everyMs: 1 });
  traces.sendTo(address, { version: "1.2.3", system: "darwin" });
  const heard: string[] = [];
  const run = (turn: Pick<HarnessTurn, "started" | "usage">) =>
    Effect.sync(() => {
      heard.push("asked");
      turn.started?.();
      turn.usage?.([]);
      return "completed";
    });
  const harness = tracing((_site, _own, _picked, of) => {
    heard.push(`application ${String(of?.application)}`);
    return { runTurn: run, runSearch: run };
  }, traces)(undefined, false, undefined, { application: 7 });
  const told = {
    started: () => {
      heard.push("started");
    },
    usage: () => {
      heard.push("used");
    },
  };
  await Effect.runPromise(harness.runTurn({ ...TURN, ...told }));
  await Effect.runPromise(harness.runSearch({ ...SEARCH, ...told }));
  assert.deepEqual(heard, [
    "application 7",
    "asked",
    "started",
    "used",
    "asked",
    "started",
    "used",
  ]);
  await until((sent) => lines(sent).includes("agent.search codex completed"));
  assert.deepEqual(lines(received), ["agent.turn codex completed", "agent.search codex completed"]);
});
