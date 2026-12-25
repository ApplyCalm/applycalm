// Runs a tool that prints one JSON event a line, and passes on what each line says.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { Effect } from "effect";
import { steersOf } from "../steer.ts";
import { spawnTold, type ToldPrograms, TurnPrograms } from "../turn-programs.ts";
import type { ModelUse } from "../token-usage.ts";
import type { Limit, LimitWindow } from "../usage-limits.ts";
import { CliFailure, type CliProvider, type CliTurn } from "./provider.ts";

export interface CliCommand {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly input?: string;
  /** What the tool reads for words sent into its turn, for one that takes them. */
  readonly steer?: (id: string, words: string) => string;
}

/** What one line of a tool's output means for the turn. */
export type Heard =
  | { readonly kind: "started" }
  | { readonly kind: "said"; readonly words: string }
  | { readonly kind: "found"; readonly addresses: readonly string[] }
  | { readonly kind: "read"; readonly ids: readonly string[] }
  | { readonly kind: "dropped"; readonly ids: readonly string[] }
  | { readonly kind: "cut" }
  | { readonly kind: "ended" }
  | { readonly kind: "limits"; readonly windows: readonly LimitWindow[] }
  | { readonly kind: "usage"; readonly used: readonly ModelUse[] }
  | { readonly kind: "failed"; readonly step: string; readonly limit?: Limit | undefined };

const STOP_MS = 2000;

// A tool that takes words while it works reads them from its input, which stays open for them.
function launch(command: CliCommand, told: ToldPrograms | undefined) {
  const child = spawnTold({ ...command, windowsHide: true }, told);
  child.stderr.resume();
  child.once("error", () => child.stdout.destroy());
  // A tool can answer and exit with its input unread, and its answer still counts. The wait for it
  // ends with its output, which a program it started can hold open long after the tool's exit.
  child.stdin.on("error", () => {
    if (child.stdout.destroyed) return;
    const wait = setTimeout(() => child.stdout.destroy(), STOP_MS);
    child.stdout.once("close", () => clearTimeout(wait));
  });
  // A tool can exit while a program it started still holds its pipes.
  const exited = new Promise<void>((done) => {
    child.once("exit", () => done());
    child.once("error", () => done());
  });
  if (command.steer) child.stdin.write(command.input ?? "");
  else child.stdin.end(command.input ?? "");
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
      Effect.flatMap(TurnPrograms, (told) =>
        Effect.try({
          try: () => launch(command, told),
          catch: () => new CliFailure({ provider, step: "launch" }),
        }),
      ),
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

const ABOUT_WORDS: readonly Heard["kind"][] = ["read", "dropped", "cut"];

/** The words sent into the turn `child` works on, and what its lines say of them. */
function steersInto(child: ChildProcessWithoutNullStreams, command: CliCommand, turn: CliTurn) {
  const { steer } = command;
  let cut = false;
  const steers = steersOf("found" in turn ? undefined : turn.takesWords, async (id, words) =>
    child.stdin.write(steer?.(id, words) ?? ""),
  );
  return {
    open: () => steer && steers.open(),
    end: steers.end,
    /** Whether `heard` tells of sent words alone, so the turn goes on, or cuts the turn off. */
    heed(heard: Heard) {
      if (heard.kind === "read") for (const id of heard.ids) steers.read(id);
      if (heard.kind === "dropped") for (const id of heard.ids) steers.dropped(id);
      if (heard.kind !== "dropped") cut = heard.kind === "cut";
      // As T3 Code recorded it, Claude Code cuts a reply off for words it has yet to read, then
      // reads them. With none left to read nothing follows, so the turn is over.
      if (cut && steers.waiting().length === 0) return "over";
      return ABOUT_WORDS.includes(heard.kind) ? "goes on" : undefined;
    },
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
    const steers = steersInto(child, command, turn);
    let started = false;
    const fail = (step: string, limit?: Limit) => {
      // A tool past its lockdown gets no time to wind down.
      if (step === "lockdown") child.kill("SIGKILL");
      return new CliFailure({ provider, step, ...(limit ? { limit } : {}) });
    };
    // The workspace can fail to keep the words, which is no failure of the tool.
    const heed = async (heard: Heard) => {
      if (heard.kind === "failed") throw fail(heard.step, heard.limit);
      if (heard.kind === "limits") turn.limits?.(heard.windows);
      // A turn that ends before its tools are known never began, so it counts nothing.
      if (heard.kind === "usage" && started) turn.usage?.(heard.used);
      if (heard.kind === "limits" || heard.kind === "usage") return undefined;
      const words = steers.heed(heard);
      if (words === "over") throw fail(started ? "prompt" : "lockdown");
      if (words === "goes on") return undefined;
      // Claude Code can say it again once it has words sent into the turn, which began once.
      if (started && heard.kind === "started") return undefined;
      // The first line says which tools the turn has, so nothing counts before it.
      started ||= heard.kind === "started";
      if (!started) throw fail("lockdown");
      const end = await hear(heard).catch((error: unknown) => ({ error }));
      if (heard.kind === "started") steers.open();
      return end;
    };
    const ended = async () => {
      for await (const line of linesOf(child))
        for (const heard of read(line)) {
          if (stopped.aborted) break;
          const end = await heed(heard);
          if (end !== undefined) return end;
        }
      throw new CliFailure({ provider, step: "closed" });
    };
    return ended().finally(steers.end);
  }).pipe(
    Effect.flatMap((end) =>
      typeof end === "string" ? Effect.succeed(end) : Effect.die(end.error),
    ),
  );
