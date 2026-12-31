import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { completedTurns, runDirectory } from "../run-scope.ts";

await test("a turn already in the queue survives the process exit", async () => {
  const turn = await Effect.runPromise(
    Effect.gen(function* () {
      const stopped = yield* Deferred.make<never, Error>();
      const { complete, waitTurn } = yield* completedTurns(Deferred.await(stopped));
      yield* complete({ id: "earlier", status: "completed", items: [] });
      yield* complete({ id: "wanted", status: "interrupted", items: [] });
      yield* Deferred.fail(stopped, new Error("process exited"));
      yield* Effect.yieldNow;
      return yield* waitTurn("wanted");
    }).pipe(Effect.scoped),
  );
  assert.equal(turn.id, "wanted");
  assert.equal(turn.status, "interrupted");
});

await test("the wait after a hold ends with the process error, even after an unrelated turn", async () => {
  const failure = new Error("process exited");
  const ended = await Effect.runPromise(
    Effect.gen(function* () {
      const stopped = yield* Deferred.make<never, Error>();
      const { complete, waitTurn } = yield* completedTurns(Deferred.await(stopped));
      const holding = yield* Effect.forkChild(
        waitTurn("wanted").pipe(
          Effect.timeoutOrElse({ duration: "1 minute", orElse: () => Effect.succeed(undefined) }),
        ),
        { startImmediately: true },
      );
      yield* TestClock.adjust("1 minute");
      assert.equal(yield* Fiber.join(holding), undefined);
      const waiting = yield* Effect.forkChild(Effect.timeout(waitTurn("wanted"), "1 minute"), {
        startImmediately: true,
      });
      yield* complete({ id: "earlier", status: "completed", items: [] });
      yield* Deferred.fail(stopped, failure);
      yield* TestClock.adjust("1 minute");
      return yield* Fiber.await(waiting);
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  assert.ok(Exit.isFailure(ended));
  assert.ok(Cause.hasFails(ended.cause));
  assert.equal(Cause.squash(ended.cause), failure);
});

await test("the reader gets the original defect if the stop signal fails unexpectedly", async () => {
  const fault = new Error("stop signal failed");
  const ended = await Effect.runPromise(
    Effect.gen(function* () {
      const { waitTurn } = yield* completedTurns(Effect.die(fault));
      const waiting = yield* Effect.forkChild(Effect.timeout(waitTurn("wanted"), "1 minute"), {
        startImmediately: true,
      });
      yield* TestClock.adjust("1 minute");
      return yield* Fiber.await(waiting);
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
  );
  assert.ok(Exit.isFailure(ended));
  assert.equal(Cause.squash(ended.cause), fault);
  assert.ok(Cause.hasDies(ended.cause));
});

for (const failed of [true, false]) {
  const when = failed ? "on a setup error" : "on success";
  await test(`the working folder disappears ${when} and the report stays`, async () => {
    const parent = mkdtempSync(join(tmpdir(), "applycalm-report-"));
    const report = join(parent, "report.txt");
    const failure = new Error("setup failed");
    try {
      writeFileSync(report, "preserve this");
      const ended = await Effect.runPromiseExit(
        Effect.gen(function* () {
          const run = yield* runDirectory(parent);
          writeFileSync(join(run, "scratch.txt"), "temporary");
          if (failed) yield* Effect.fail(failure);
        }).pipe(Effect.scoped),
      );
      if (failed) {
        assert.ok(Exit.isFailure(ended));
        assert.equal(Cause.squash(ended.cause), failure);
      } else assert.ok(Exit.isSuccess(ended));
      assert.deepEqual(readdirSync(parent), ["report.txt"]);
      assert.equal(readFileSync(report, "utf8"), "preserve this");
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
}
