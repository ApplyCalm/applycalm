// Starts Codex's app server as a child process and speaks to it over its standard input and output.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Effect, type Scope, Stream } from "effect";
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

/** Starts Codex's app server, and stops it when the scope closes. */
export const startCodex = (command: CodexCommand): Effect.Effect<Transport, never, Scope.Scope> =>
  Effect.gen(function* () {
    const child = yield* Effect.acquireRelease(
      Effect.sync(() =>
        spawn(command.program, command.args, {
          cwd: command.cwd,
          env: command.env,
          stdio: ["pipe", "pipe", "pipe"],
        }),
      ),
      (started) => Effect.sync(() => started.kill()),
    );
    let said = "";
    let ended = "it is still running";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (text: string) => {
      said = `${said}${text}`.slice(-KEPT_ERROR_TEXT);
    });
    child.on("error", (error) => {
      ended = `it could not start: ${error.message}`;
    });
    child.on("exit", (code, signal) => {
      ended =
        signal === null ? `it exited with code ${String(code)}` : `it was stopped by ${signal}`;
    });
    const why = () => new CodexGone({ message: `Codex stopped: ${ended}. ${said.trim()}`.trim() });
    const lines = Stream.fromAsyncIterable(createInterface({ input: child.stdout }), why).pipe(
      Stream.concat(Stream.suspend(() => Stream.fail(why()))),
    );
    const send = (line: string) =>
      Effect.callback<void, CodexGone>((resume) => {
        child.stdin.write(line, (error) => {
          resume(error === null || error === undefined ? Effect.void : Effect.fail(why()));
        });
      });
    const transport: Transport = { send, lines };
    return transport;
  });
