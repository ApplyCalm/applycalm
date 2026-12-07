import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { startCodex } from "../../src/codex/process.ts";
import { isGone, until } from "./processes.ts";

const ENV = { PATH: "/usr/bin:/bin" };

/**
 * Writes a made-up Codex in `bin` that marks a SIGTERM, then runs `onTerm`. It waits in short
 * sleeps: macOS's sh can hold a trap until a long `wait` ends. Removing `bin` ends it too, so a
 * test that fails cannot leave it running.
 */
function madeUpCodex(bin: string, onTerm: string): string {
  const program = join(bin, "codex");
  writeFileSync(
    program,
    [
      "#!/bin/sh",
      'here=$(dirname "$0")',
      `trap 'touch "$here/term"${onTerm}' TERM`,
      'echo $$ > "$here/pid.part" && mv "$here/pid.part" "$here/pid"',
      'while [ -d "$here" ]; do /bin/sleep 0.1; done',
      "",
    ].join("\n"),
  );
  chmodSync(program, 0o755);
  return program;
}

/** Starts the made-up Codex in `bin` in a scope of its own, and answers once it runs. */
const started = (bin: string, onTerm: string) =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    const program = madeUpCodex(bin, onTerm);
    yield* startCodex({ program, args: ["app-server"], cwd: bin, env: ENV }).pipe(
      Scope.provide(scope),
    );
    const pidFile = join(bin, "pid");
    yield* Effect.promise(() => until(() => existsSync(pidFile)));
    return { scope, pid: Number(readFileSync(pidFile, "utf8").trim()) };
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
      const closing = yield* Effect.forkChild(Scope.close(scope, Exit.void));
      yield* Effect.promise(() => until(() => existsSync(join(bin, "term"))));
      yield* TestClock.adjust("1999 millis");
      const early = { closed: closing.pollUnsafe() !== undefined, gone: isGone(pid) };
      yield* TestClock.adjust("1 millis");
      yield* Fiber.join(closing);
      return { early, gone: isGone(pid) };
    }),
  );
  assert.deepEqual(seen.early, { closed: false, gone: false });
  assert.equal(seen.gone, true);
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
