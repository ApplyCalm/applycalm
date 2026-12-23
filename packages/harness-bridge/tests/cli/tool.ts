// A turn on a stand-in for a provider's command line tool, in a temporary folder removed after.
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Result } from "effect";
import { cliHarness, inspectCli } from "../../src/cli/harness.ts";
import type { CliProvider } from "../../src/cli/provider.ts";
import type { Steer } from "../../src/steer.ts";

/** Puts a stand-in for `tool` in `folder`, under the name its vendor gives the command. */
export function plantCli(folder: string, tool: CliProvider, command: string = tool) {
  const program = join(folder, command);
  const words = [process.execPath, join(import.meta.dirname, "replay.ts"), folder, tool];
  writeFileSync(
    program,
    `#!/bin/sh
ELECTRON_RUN_AS_NODE=1 exec ${words.map((word) => JSON.stringify(word)).join(" ")} "$@"
`,
    { mode: 0o755 },
  );
  return program;
}

export async function withTool<A>(
  provider: CliProvider,
  work: (tool: Awaited<ReturnType<typeof toolIn>>) => Promise<A>,
  signedOut = false,
): Promise<A> {
  const folder = await mkdtemp(join(tmpdir(), "cli-tool-"));
  try {
    if (signedOut) writeFileSync(join(folder, "signed-out"), "");
    return await work(toolIn(folder, provider));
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

const ended = async (
  run: Effect.Effect<string, { readonly step: string }>,
  options?: Effect.RunOptions,
) => {
  const result = await Effect.runPromise(Effect.result(run), options);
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
  // A stand-in the words never reach waits for good, and would keep the test's process alive.
  const end = await ended(run({ takesWords }), { signal: AbortSignal.timeout(10_000) });
  const [at, later] = await Promise.all(got);
  return { end, taken: got.length > 0, at, later };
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

function toolIn(folder: string, provider: CliProvider) {
  const env = { PATH: process.env["PATH"] ?? "", HOME: folder, OPENAI_API_KEY: "sample" };
  const setup = { program: plantCli(folder, provider), env };
  const cwd = join(folder, "run");
  mkdirSync(cwd);
  const said: string[] = [];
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
      await save?.();
    },
  };
  const turn = { ...base, server: SERVER };
  const search = {
    ...base,
    found: async (addresses: readonly string[]) => {
      found.push(...addresses);
    },
  };
  const harness = (model: string, effort?: string) => {
    const made = cliHarness(() => setup, `${provider}/${model}`, effort);
    if (!made) throw new Error("No harness");
    return made;
  };
  return {
    cwd,
    said,
    found,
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
    plant: (name: string) => writeFileSync(join(folder, name), ""),
    failClose: () => writeFileSync(join(folder, "stuck-close"), ""),
    kept: (name: string) => readFile(join(folder, name), "utf8"),
  };
}
