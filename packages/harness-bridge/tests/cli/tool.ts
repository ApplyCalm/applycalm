// A turn on a stand-in for a provider's command line tool, in a temporary folder removed after.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Result, Schema } from "effect";
import { cliHarness, inspectCli } from "../../src/cli/harness.ts";
import type { CliProvider, CliSetup } from "../../src/cli/provider.ts";
import type { AskPerson } from "../../src/asks.ts";
import type { Steer } from "../../src/steer.ts";
import type { ModelUse } from "../../src/token-usage.ts";
import type { Typed } from "../../src/typed.ts";
import type { LimitWindow } from "../../src/usage-limits.ts";
import { plantProgram } from "../program.ts";

// macOS checks a new program file the first time it starts, for seconds when many are new at once.
// Every stand-in is therefore a link to one script, which has started before the first test.
const shared = mkdtempSync(join(tmpdir(), "cli-tool-script-"));
process.once("exit", () => rmSync(shared, { recursive: true, force: true, maxRetries: 3 }));
const WINDOWS = process.platform === "win32";
const script = join(shared, "script");
const REPLAY = join(import.meta.dirname, "replay.ts");
const replay = [process.execPath, REPLAY];

// A test's install script can put a link of its own in front of the planted one.
const SCRIPT = `#!/bin/sh
[ -L "$0" ] || exit 0
planted=$0
while to=$(/usr/bin/readlink "$planted") && [ "\${to%/*}" != ${JSON.stringify(shared)} ]; do planted=$to; done
ELECTRON_RUN_AS_NODE=1 exec ${replay.map((word) => JSON.stringify(word)).join(" ")} "\${planted%/*}" "\${to##*/}" "$@"
`;
if (!WINDOWS) {
  writeFileSync(script, SCRIPT, { mode: 0o755 });
  if (spawnSync(script).status !== 0) throw new Error("The stand-in script did not start");
}

/** Puts a stand-in for `tool` in `folder`, under the name its vendor gives the command. */
export function plantCli(folder: string, tool: CliProvider, command: string = tool) {
  const program = join(folder, command);
  if (WINDOWS) return plantProgram(REPLAY, `${program}.exe`, [folder, tool]);
  // The script reads the tool from the name of the file the link leads to.
  const named = join(shared, tool);
  if (!existsSync(named)) linkSync(script, named);
  symlinkSync(named, program);
  return program;
}

/** What the person set for the tool: what they typed, their own setup, and how they answer it. */
interface Own {
  readonly typed?: Typed;
  readonly ownSetup?: boolean;
  readonly asks?: AskPerson;
}

export async function withTool<A>(
  provider: CliProvider,
  work: (tool: Awaited<ReturnType<typeof toolIn>>) => Promise<A>,
  { signedOut = false, ...own }: { signedOut?: boolean } & Own = {},
): Promise<A> {
  const folder = await mkdtemp(join(tmpdir(), "cli-tool-"));
  try {
    if (signedOut) writeFileSync(join(folder, "signed-out"), "");
    return await work(toolIn(folder, provider, own));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const parts = {
  prompt: "Only fill the form.",
  compactPrompt: "Keep the answers.",
  task: "Fill it",
};

const SERVER = {
  url: "http://127.0.0.1:1/mcp",
  authorization: "Bearer sample-token",
  toolTimeoutSec: 60,
};

const ended = async (run: Effect.Effect<string, { readonly step: string }>) => {
  // A stand-in can wait for good, and would keep the test's process alive.
  const signal = AbortSignal.timeout(10_000);
  const result = await Effect.runPromise(Effect.result(run), { signal });
  return Result.isFailure(result) ? result.failure.step : result.success;
};

/** Sends `words` into the turn `run` starts as soon as it takes them, and when its agent got each. */
async function steered(
  run: (part: { takesWords: (steer: Steer) => void }) => Parameters<typeof ended>[0],
  words: readonly string[],
) {
  const got: ReturnType<Steer>[] = [];
  const takesWords = (steer: Steer) => {
    got.push(...words.map(steer));
  };
  const end = await ended(run({ takesWords }));
  const [at, later] = await Promise.all(got);
  return { end, taken: got.length > 0, at, later };
}

const argumentsIn = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

async function lastArgs(folder: string) {
  const calls = (await readFile(join(folder, "calls"), "utf8")).trim().split("\n");
  return argumentsIn(calls.at(-1) ?? "").slice(1);
}

const runs = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/** Waits until the stand-in in `folder` has gone. */
async function gone(folder: string) {
  const pid = Number(await readFile(join(folder, "pid"), "utf8"));
  for (const last = Date.now() + 5000; runs(pid);)
    if (Date.now() > last) throw new Error("The tool still runs");
    else await new Promise((done) => setImmediate(done));
}

const keepIn =
  <A>(kept: A[]) =>
  (told: A) =>
    kept.push(told);

const harnessOf = (provider: CliProvider, setup: CliSetup) => (model: string, effort?: string) => {
  const made = cliHarness(() => setup, `${provider}/${model}`, effort);
  if (!made) throw new Error("No harness");
  return made;
};

function setupIn(folder: string, provider: CliProvider, { typed, ownSetup }: Own) {
  const env = { PATH: process.env["PATH"] ?? "", HOME: folder, OPENAI_API_KEY: "sample" };
  return {
    program: plantCli(folder, provider),
    env,
    ...(typed ? { typed } : {}),
    ...(ownSetup ? { ownSetup } : {}),
  };
}

/** What a turn has beside a search: its server, how it asks, and what hears of its limits and use. */
const hearing = (limits: (readonly LimitWindow[])[], used: (readonly ModelUse[])[], own: Own) => ({
  server: SERVER,
  limits: keepIn(limits),
  usage: keepIn(used),
  ...(own.asks ? { asks: own.asks } : {}),
});

/** What a test puts beside the tool, and what the tool leaves there. */
const filesOf = (folder: string) => ({
  home: folder,
  plant: (name: string, content = "") => writeFileSync(join(folder, name), content),
  failClose: () => writeFileSync(join(folder, "stuck-close"), ""),
  kept: (name: string) => readFile(join(folder, name), "utf8"),
  /** The arguments of the last start. */
  lastArgs: () => lastArgs(folder),
});

function toolIn(folder: string, provider: CliProvider, own: Own) {
  const setup = setupIn(folder, provider, own);
  const cwd = join(folder, "run");
  mkdirSync(cwd);
  const said: string[] = [];
  const second = Promise.withResolvers<void>();
  const limits: (readonly LimitWindow[])[] = [];
  const used: (readonly ModelUse[])[] = [];
  const found: string[] = [];
  let starts = 0;
  let save: (() => Promise<void>) | undefined;
  const base = {
    ...parts,
    cwd,
    started: () => {
      starts += 1;
    },
    said: async (words: string) => {
      said.push(words);
      if (said.length === 2) second.resolve();
      await save?.();
    },
  };
  const turn = { ...base, ...hearing(limits, used, own) };
  const search = {
    ...base,
    found: async (addresses: readonly string[]) => {
      found.push(...addresses);
    },
  };
  const harness = harnessOf(provider, setup);
  return {
    cwd,
    said,
    secondReply: second.promise,
    found,
    limits,
    used,
    starts: () => starts,
    turn: (model: string) => harness(model).runTurn(turn),
    run: (model: string, pictures: { kind: "png"; bytes: Uint8Array }[] = []) =>
      ended(harness(model).runTurn({ ...turn, pictures })),
    runAt: (model: string, effort: string) => ended(harness(model, effort).runTurn(turn)),
    steer: (model: string, words: string | readonly string[], scenario = "") => {
      if (scenario) writeFileSync(join(folder, "steers"), scenario);
      return steered((part) => harness(model).runTurn({ ...turn, ...part }), [words].flat());
    },
    search: (model: string, effort?: string) => ended(harness(model, effort).runSearch(search)),
    models: () => Effect.runPromise(Effect.result(inspectCli(provider, setup, folder))),
    stray: (path = "/sample.txt", id = "foreign") =>
      writeFileSync(join(folder, "strays"), JSON.stringify({ path, id })),
    /** Stands in for a workspace that keeps no words until the tool has gone. */
    saveOnceGone: () => {
      save = () => gone(folder);
    },
    ...filesOf(folder),
  };
}
