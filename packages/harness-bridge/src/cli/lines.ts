// Runs a tool that prints one JSON event a line, and passes on what each line says.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { Effect } from "effect";
import { CliFailure, type CliProvider, type CliTurn } from "./provider.ts";

export interface CliCommand {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly input?: string;
}

/** What one line of a tool's output means for the turn. */
export type Heard =
  | { readonly kind: "started" }
  | { readonly kind: "said"; readonly words: string }
  | { readonly kind: "found"; readonly addresses: readonly string[] }
  | { readonly kind: "ended" }
  | { readonly kind: "failed"; readonly step: string };

const STOP_MS = 2000;

function launch(command: CliCommand) {
  const child = spawn(command.program, command.args, {
    cwd: command.cwd,
    env: command.env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stderr.resume();
  child.once("error", () => child.stdout.destroy());
  child.stdin.on("error", () => child.stdout.destroy());
  // A tool can exit while a program it started still holds its pipes.
  const exited = new Promise<void>((done) => {
    child.once("exit", () => done());
    child.once("error", () => done());
  });
  child.stdin.end(command.input ?? "");
  return {
    child,
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      const force = setTimeout(() => child.kill("SIGKILL"), STOP_MS);
      await exited;
      clearTimeout(force);
      child.stdout.destroy();
      child.stderr.destroy();
    },
  };
}

// Only LF ends an event. A CV can contain Unicode line separators.
async function* linesOf(child: ChildProcessWithoutNullStreams) {
  let part = "";
  for await (const chunk of child.stdout.setEncoding("utf8")) {
    part += String(chunk);
    const lines = part.split("\n");
    part = lines.pop() ?? "";
    yield* lines.filter((line) => line.trim() !== "");
  }
  if (part.trim() !== "") yield part;
}

const withTool = <A>(
  provider: CliProvider,
  command: CliCommand,
  work: (child: ChildProcessWithoutNullStreams, stopped: AbortSignal) => Promise<A>,
) =>
  Effect.scoped(
    Effect.acquireRelease(
      Effect.try({
        try: () => launch(command),
        catch: () => new CliFailure({ provider, step: "launch" }),
      }),
      (tool) => Effect.promise(() => tool.stop()),
    ).pipe(
      Effect.flatMap(({ child }) =>
        Effect.tryPromise({
          try: (stopped) => work(child, stopped),
          catch: (error) =>
            error instanceof CliFailure ? error : new CliFailure({ provider, step: "transport" }),
        }),
      ),
    ),
  );

/** Everything a short command of the tool prints, such as whether the person is signed in. */
export const readTool = (provider: CliProvider, command: CliCommand) =>
  withTool(provider, command, async (child) => {
    const lines: string[] = [];
    for await (const line of linesOf(child)) lines.push(line);
    return lines;
  }).pipe(
    Effect.timeoutOrElse({
      duration: "20 seconds",
      orElse: () => Effect.fail(new CliFailure({ provider, step: "startup" })),
    }),
  );

/** Passes on the words and addresses of a turn. A search turn speaks only its last words. */
function listener(turn: CliTurn) {
  let last = "";
  const found: string[] = [];
  return async (heard: Heard): Promise<string | undefined> => {
    if (heard.kind === "started") turn.started?.();
    if (heard.kind === "found") found.push(...heard.addresses);
    if (heard.kind === "said" && "found" in turn) last = heard.words;
    if (heard.kind === "said" && !("found" in turn)) await turn.said?.(heard.words);
    if (heard.kind !== "ended") return undefined;
    if (last !== "") await turn.said?.(last);
    if ("found" in turn && found.length > 0) await turn.found(found);
    return "completed";
  };
}

/** Runs one turn of a tool whose events `read` turns into what the turn hears. */
export const runLines = (
  provider: CliProvider,
  command: CliCommand,
  turn: CliTurn,
  read: (line: string) => readonly Heard[],
) =>
  withTool(provider, command, async (child, stopped) => {
    const hear = listener(turn);
    let started = false;
    const fail = (step: string) => {
      // A tool past its lockdown gets no time to wind down.
      if (step === "lockdown") child.kill("SIGKILL");
      return new CliFailure({ provider, step });
    };
    // The workspace can fail to keep the words, which is no failure of the tool.
    const heed = async (heard: Heard) => {
      if (heard.kind === "failed") throw fail(heard.step);
      // The first line says which tools the turn has, so nothing counts before it.
      started ||= heard.kind === "started";
      if (!started) throw fail("lockdown");
      return hear(heard).catch((error: unknown) => ({ error }));
    };
    for await (const line of linesOf(child))
      for (const heard of read(line)) {
        if (stopped.aborted) break;
        const end = await heed(heard);
        if (end !== undefined) return end;
      }
    throw new CliFailure({ provider, step: "closed" });
  }).pipe(
    Effect.flatMap((end) =>
      typeof end === "string" ? Effect.succeed(end) : Effect.die(end.error),
    ),
  );
