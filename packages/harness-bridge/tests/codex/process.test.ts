import assert from "node:assert/strict";
import { once } from "node:events";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect, Exit, Fiber, Scope, Stream } from "effect";
import { TestClock } from "effect/testing";
import { CodexGone } from "../../src/codex/client.ts";
import { linesOf, startCodex } from "../../src/codex/process.ts";
import { TurnPrograms } from "../../src/turn-programs.ts";
import { isGone, until } from "./processes.ts";

const ENV = { PATH: "/usr/bin:/bin" };

/**
 * Writes a made-up Codex in `bin` that marks a SIGTERM, then runs `onTerm`. It counts a beat each
 * short sleep: macOS's sh can hold a trap until a long `wait` ends. Removing `bin` ends it too,
 * so a test that fails cannot leave it running.
 */
function madeUpCodex(bin: string, onTerm: string): string {
  const program = join(bin, "codex");
  writeFileSync(
    program,
    [
      "#!/bin/sh",
      'here=$(dirname "$0")',
      `trap 'touch "$here/term"${onTerm}' TERM`,
      "n=0",
      'beat() { n=$((n+1)); echo $n > "$here/beat.part" && mv "$here/beat.part" "$here/beat"; }',
      'beat && echo $$ > "$here/pid.part" && mv "$here/pid.part" "$here/pid"',
      'while [ -d "$here" ]; do /bin/sleep 0.1; beat; done',
      "",
    ].join("\n"),
  );
  chmodSync(program, 0o755);
  return program;
}

/** Answers with the pid of the made-up Codex in `bin` once it runs. */
const pidOf = (bin: string) =>
  Effect.promise(async () => {
    const pidFile = join(bin, "pid");
    await until(() => existsSync(pidFile));
    return Number(readFileSync(pidFile, "utf8").trim());
  });

/** Starts the made-up Codex in `bin` in a scope of its own, and answers once it runs. */
const started = (bin: string, onTerm: string) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    const program = madeUpCodex(bin, onTerm);
    yield* startCodex({ program, args: ["app-server"], cwd: bin, env: ENV }).pipe(
      Scope.provide(scope),
    );
    return { scope, pid: yield* pidOf(bin) };
  });

/** The last beat the made-up Codex in `bin` counted. */
const beatOf = (bin: string) => readFileSync(join(bin, "beat"), "utf8");

/**
 * Lets `ending`, which stops a made-up Codex that ignores SIGTERM and answers whether Codex was
 * gone as it ended, run on the test clock. Answers too what was seen 1 ms before the 2 s, once
 * Codex had beaten again.
 */
const killedAfter2s = (bin: string, pid: number, ending: Fiber.Fiber<boolean>) =>
  Effect.gen(function* () {
    yield* Effect.promise(() => until(() => existsSync(join(bin, "term"))));
    yield* TestClock.adjust("1999 millis");
    const before = beatOf(bin);
    yield* Effect.promise(() => until(() => isGone(pid) || beatOf(bin) !== before));
    const early = { ended: ending.pollUnsafe() !== undefined, gone: isGone(pid) };
    yield* TestClock.adjust("1 millis");
    return { early, goneAsEnded: yield* Fiber.join(ending) };
  });

/** Runs `effect` on a test clock with a fresh folder, which it removes after. */
async function inFolder<A>(effect: (bin: string) => Effect.Effect<A>): Promise<A> {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-codex-"));
  try {
    return await Effect.runPromise(effect(bin).pipe(Effect.provide(TestClock.layer())));
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

void test("a Codex that ignores SIGTERM gets SIGKILL after 2 s, and the scope closes once it is gone", async () => {
  const seen = await inFolder((bin) =>
    Effect.gen(function* () {
      const { scope, pid } = yield* started(bin, "");
      const closing = Effect.map(Scope.close(scope, Exit.void), () => isGone(pid));
      return yield* killedAfter2s(bin, pid, yield* Effect.forkChild(closing));
    }),
  );
  assert.deepEqual(seen.early, { ended: false, gone: false });
  assert.equal(seen.goneAsEnded, true);
});

void test("a stopped run whose Codex ignores SIGTERM ends only once SIGKILL has ended Codex", async () => {
  const seen = await inFolder((bin) =>
    Effect.gen(function* () {
      const program = madeUpCodex(bin, "");
      const codex = startCodex({ program, args: ["app-server"], cwd: bin, env: ENV });
      const run = yield* Effect.forkChild(Effect.scoped(Effect.andThen(codex, Effect.never)));
      const pid = yield* pidOf(bin);
      const stopping = Effect.map(Fiber.interrupt(run), () => isGone(pid));
      return yield* killedAfter2s(bin, pid, yield* Effect.forkChild(stopping));
    }),
  );
  assert.deepEqual(seen.early, { ended: false, gone: false });
  assert.equal(seen.goneAsEnded, true);
});

void test("a Codex that exits on SIGTERM is gone as the scope closes, with no wait", async () => {
  const gone = await inFolder((bin) =>
    Effect.gen(function* () {
      const { scope, pid } = yield* started(bin, "; exit 143");
      yield* Scope.close(scope, Exit.void);
      return isGone(pid);
    }),
  );
  assert.equal(gone, true);
});

void test("a scope whose Codex has already exited closes with no wait", async () => {
  const closed = await inFolder((bin) =>
    Effect.gen(function* () {
      const { scope, pid } = yield* started(bin, "");
      rmSync(bin, { recursive: true, force: true });
      yield* Effect.promise(() => until(() => isGone(pid)));
      return yield* Effect.exit(Scope.close(scope, Exit.void));
    }),
  );
  assert.ok(Exit.isSuccess(closed), String(closed));
});

void test("a run stopped as its Codex is spawned, a spawn that fails, leaves no uncaught error", async () => {
  const uncaught: unknown[] = [];
  const keep = (error: unknown) => uncaught.push(error);
  process.on("uncaughtException", keep);
  try {
    const ended = await inFolder((bin) =>
      Effect.gen(function* () {
        let run: Fiber.Fiber<unknown> | undefined;
        // The stop arrives while the spawn runs, so the run ends as soon as Codex is spawned.
        const command = {
          get program() {
            if (run !== undefined) Effect.runFork(Fiber.interrupt(run));
            return join(bin, "no-codex");
          },
          args: [],
          cwd: bin,
          env: ENV,
        };
        run = yield* Effect.forkChild(
          Effect.scoped(Effect.andThen(Effect.yieldNow, startCodex(command))),
        );
        const exit = yield* Fiber.await(run);
        // A spawn that fails tells so on the next tick, which has passed once the loop turns.
        yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
        return Exit.hasInterrupts(exit);
      }),
    );
    assert.equal(ended, true, "the run was stopped as Codex was spawned");
    assert.deepEqual(uncaught, []);
  } finally {
    process.off("uncaughtException", keep);
  }
});

// A made-up Codex that closes its input and finishes its diagnostic before the first send.
const closesInput = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "codex",
  "closes-input.ts",
);

void test("a send to a Codex that closed its input fails, says why, and leaves no uncaught error", async () => {
  const uncaught: unknown[] = [];
  const keep = (error: unknown) => uncaught.push(error);
  process.on("uncaughtException", keep);
  try {
    const failed = await inFolder((bin) =>
      Effect.scoped(
        Effect.gen(function* () {
          // The PATH that finds Bun, which runs the made-up Codex.
          const env = { PATH: process.env["PATH"] ?? "" };
          const diagnostic = Promise.withResolvers<void>();
          const codex = yield* startCodex({
            program: closesInput,
            args: ["app-server"],
            cwd: bin,
            env,
          }).pipe(
            Effect.provideService(TurnPrograms, {
              started: (child) => {
                assert.ok(child.stderr);
                child.stderr.once("end", diagnostic.resolve);
              },
            }),
          );
          yield* Effect.promise(() => diagnostic.promise);
          const said = Effect.match(codex.send("{}\n"), {
            onSuccess: () => "sent",
            onFailure: (gone) => gone.message,
          });
          // On a busy Mac the closed input still takes a send for some milliseconds.
          const refused = Effect.gen(function* () {
            let words = yield* said;
            while (words === "sent") {
              yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
              words = yield* said;
            }
            return words;
          });
          const first = yield* Effect.orDie(Effect.timeout(refused, "10 seconds"));
          // The stream tells of the failed write after its callback, once the loop has turned.
          yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
          return { first, second: yield* said };
        }),
      ),
    );
    assert.match(failed.first, /^Codex stopped: it closed its input: write EPIPE/);
    assert.match(failed.second, /^Codex stopped: it closed its input: write EPIPE/);
    assert.match(failed.first, /\. x{1996}last$/);
    assert.deepEqual(uncaught, []);
  } finally {
    process.off("uncaughtException", keep);
  }
});

void test("output that ends before it is read still gives each line, then why Codex stopped", async () => {
  const output = new PassThrough();
  const lines = linesOf(output, () => new CodexGone({ message: "Codex stopped: it exited." }));
  const ended = once(output, "end");
  output.end('{"id":0}\n{"id":1}\n');
  await ended;
  const read: string[] = [];
  const stopped = await Effect.runPromise(
    Stream.runForEach(lines, (line) => Effect.sync(() => read.push(line))).pipe(
      Effect.match({ onSuccess: () => "no reason", onFailure: (gone) => gone.message }),
    ),
  );
  assert.deepEqual(read, ['{"id":0}', '{"id":1}']);
  assert.equal(stopped, "Codex stopped: it exited.");
});

void test("a scope whose Codex never started closes with no wait", async () => {
  const closed = await inFolder((bin) =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      const command = { program: join(bin, "no-codex"), args: [], cwd: bin, env: ENV };
      yield* startCodex(command).pipe(Scope.provide(scope));
      return yield* Effect.exit(Scope.close(scope, Exit.void));
    }),
  );
  assert.ok(Exit.isSuccess(closed), String(closed));
});
