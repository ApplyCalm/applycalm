// Starts Codex's app server as a child process and speaks to it over its standard input and output.
import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { Effect, Option, type Scope, Stream } from "effect";
import { CodexGone, type Transport } from "./client.ts";

export interface CodexCommand {
  /** The Codex program: its path, or its name on the PATH that `env` gives. */
  readonly program: string;
  /** What follows the program: `app-server` and the settings Codex reads at launch. */
  readonly args: readonly string[];
  /** A folder made for the run, never the person's home or workspace (ARCHITECTURE §3.3). */
  readonly cwd: string;
  /** The whole environment Codex gets. Nothing of ApplyCalm's own is passed on. */
  readonly env: Readonly<Record<string, string>>;
}

// Enough of Codex's error output to say why it stopped, without keeping all of it.
const KEPT_ERROR_TEXT = 2000;
// Codex's time to exit after SIGTERM before SIGKILL, as T3 Code gives its app server.
const FORCE_KILL_AFTER = "2 seconds";
// Nothing outlives SIGKILL. The bound, from Effect's own spawner, keeps a lost exit from holding a run.
const KILLED_GRACE = "1 second";

/** Answers once `child` has exited, at once when it never started or has already exited. */
const exited = (child: ChildProcess) =>
  Effect.callback<void>((resume) => {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
      resume(Effect.void);
      return undefined;
    }
    const done = () => resume(Effect.void);
    child.once("exit", done);
    return Effect.sync(() => child.off("exit", done));
  });

/** Stops `child` and waits until it has exited, with SIGKILL when SIGTERM is not enough. */
const stop = (child: ChildProcess) =>
  Effect.gen(function* () {
    child.kill();
    const ended = yield* exited(child).pipe(Effect.timeoutOption(FORCE_KILL_AFTER));
    if (Option.isSome(ended)) return;
    child.kill("SIGKILL");
    yield* exited(child).pipe(Effect.timeoutOption(KILLED_GRACE));
  });

// What `heard` says of a Codex until it exits or closes its input.
const RUNNING = "it is still running";

/** What Codex said on its error output, and how it ended. */
interface Heard {
  said: string;
  ended: string;
}

/** Keeps in `heard` that Codex closed its input, unless it has already ended another way. */
function closedInput(heard: Heard, error: Error) {
  if (heard.ended === RUNNING) heard.ended = `it closed its input: ${error.message}`;
}

/** Keeps in `heard` what `child` says on its error output and how it ends, and gives `child`. */
function listenedTo(child: ChildProcessWithoutNullStreams, heard: Heard) {
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (text: string) => {
    heard.said = `${heard.said}${text}`.slice(-KEPT_ERROR_TEXT);
  });
  child.on("error", (error) => {
    heard.ended = `it could not start: ${error.message}`;
  });
  // A failed write ends its send in the write's callback, then the stream emits the same error,
  // which with no listener is uncaught.
  child.stdin.on("error", (error) => {
    closedInput(heard, error);
  });
  child.on("exit", (code, signal) => {
    heard.ended =
      signal === null ? `it exited with code ${String(code)}` : `it was stopped by ${signal}`;
  });
  return child;
}

/**
 * The lines Codex writes on `output`, then `why` it stopped. The iterator listens from the start,
 * as one made after `output` closed waits forever and Codex can exit before the reader runs.
 */
export const linesOf = (output: Readable, why: () => CodexGone) => {
  const lines = createInterface({ input: output })[Symbol.asyncIterator]();
  return Stream.fromAsyncIterable({ [Symbol.asyncIterator]: () => lines }, why).pipe(
    Stream.concat(Stream.suspend(() => Stream.fail(why()))),
  );
};

/** Starts Codex's app server, and stops it when the scope closes, once it has exited. */
export const startCodex = (command: CodexCommand): Effect.Effect<Transport, never, Scope.Scope> =>
  Effect.gen(function* () {
    const heard: Heard = { said: "", ended: RUNNING };
    // A stop during the spawn ends the run before the next line, so the listeners go on with it:
    // a failed spawn tells so on the next tick, and with no listener that is an uncaught error.
    const child = yield* Effect.acquireRelease(
      Effect.sync(() =>
        listenedTo(
          spawn(command.program, command.args, {
            cwd: command.cwd,
            env: command.env,
            stdio: ["pipe", "pipe", "pipe"],
          }),
          heard,
        ),
      ),
      stop,
    );
    const why = () =>
      new CodexGone({ message: `Codex stopped: ${heard.ended}. ${heard.said.trim()}`.trim() });
    const lines = linesOf(child.stdout, why);
    const send = (line: string) =>
      Effect.callback<void, CodexGone>((resume) => {
        child.stdin.write(line, (error) => {
          if (error === null || error === undefined) {
            resume(Effect.void);
            return;
          }
          closedInput(heard, error);
          resume(Effect.fail(why()));
        });
      });
    const transport: Transport = { send, lines };
    return transport;
  });
