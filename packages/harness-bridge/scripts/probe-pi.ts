// Run on Electron's Node with the path of a local Pi 1.10.0. No account is needed.
import { checkJob, localModel } from "./pi-job.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Cause, Effect, Exit, Fiber, Result } from "effect";
import { importTurn } from "../src/tools/import-task.ts";
import { startImportTools } from "../src/tools/server.ts";
import { piCommand } from "../src/pi/lockdown.ts";
import { runPi, piModels } from "../src/pi/client.ts";
import { scriptedModel } from "./scripted-model.ts";

const file = "sample.pdf";
const proposal = {
  cvs: [
    {
      file,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Sample Example", email: null, phone: null, location: null, links: [] },
      entryIds: [],
    },
  ],
  entries: [],
};

async function checkFiles(root: string, authorization: string) {
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const bytes = await readFile(join(entry.parentPath, entry.name));
    assert.ok(!bytes.includes(authorization.slice(7)), "Pi persisted the tool credential");
    assert.ok(!bytes.includes("Sample Example"), "Pi persisted the CV");
    assert.ok(!entry.name.endsWith(".jsonl"), "Pi saved a session");
  }
}

async function stopActive(
  model: Awaited<ReturnType<typeof scriptedModel>>,
  local: Parameters<typeof runPi>[0],
  turn: Parameters<typeof runPi>[1],
  selected: Parameters<typeof runPi>[2],
) {
  const args = [...local.args, "-e", join(import.meta.dirname, "pi-stop.ts")];
  const held = model.holdNext();
  const fiber = Effect.runFork(runPi({ ...local, args }, turn, selected));
  try {
    await Effect.runPromise(Effect.promise(() => held.started).pipe(Effect.timeout("20 seconds")));
  } finally {
    await Effect.runPromise(Fiber.interrupt(fiber).pipe(Effect.timeout("9 seconds")));
  }
  const exit = await Effect.runPromise(Fiber.await(fiber));
  assert.ok(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause));
  assert.equal(held.closed(), true);
  assert.equal(await readFile(join(turn.cwd, "aborted"), "utf8"), "yes");
  console.log("Pi confirmed cancellation and closed the pending request to the local model.");
}

async function checkInventory(root: string, program: string) {
  const cwd = join(root, "catalog");
  await mkdir(cwd);
  const command = await piCommand({ program, path: process.env["PATH"] ?? "" }, cwd);
  const providers = ["openai", "anthropic", "mistral"];
  const inventory = (env: Record<string, string>) =>
    Effect.runPromise(
      piModels({ ...command, env: { ...command.env, ...env } }).pipe(Effect.timeout("25 seconds")),
    );
  const empty = await inventory({});
  assert.ok(!empty.some((m) => providers.includes(m.provider)));
  for (const provider of providers) {
    const models = await inventory({ [provider.toUpperCase() + "_API_KEY"]: "synthetic" });
    assert.ok(models.some((m) => m.provider === provider));
    assert.ok(!models.some((m) => providers.includes(m.provider) && m.provider !== provider));
    console.log(
      provider,
      models.filter((m) => m.provider === provider).length,
      "offline catalog entries",
    );
  }
}

async function trial(root: string, program: string) {
  const cwd = join(root, "work");
  await mkdir(cwd);
  const received: unknown[] = [];
  const replies: string[] = [];
  const model = await scriptedModel(proposal, undefined, "pi");
  const tools = await startImportTools({ files: [file], propose: (value) => received.push(value) });
  try {
    const turn = {
      cwd,
      ...importTurn([{ name: file, text: "Sample Example, Support engineer" }]),
      said: async (words: string) => {
        replies.push(words);
      },
      server: { ...tools, toolTimeoutSec: 60 },
    };
    const setup = { program, path: process.env["PATH"] ?? "" };
    const selected = { provider: "sample", id: "scripted" };
    const command = await piCommand(setup, cwd, { turn, selected });
    const dir = command.env.PI_CODING_AGENT_DIR;
    await writeFile(join(dir, "AGENTS.md"), "SYNTHETIC_GLOBAL_RULE");
    await writeFile(join(root, "AGENTS.md"), "SYNTHETIC_PROJECT_RULE");
    const local = await localModel(command, model.baseURL);
    assert.ok(!command.args.join(" ").includes(tools.authorization.slice(7)));
    assert.ok(!command.args.join(" ").includes("Sample Example"));
    const run = runPi(local, turn, selected, "high");
    assert.equal(await Effect.runPromise(run.pipe(Effect.timeout("60 seconds"))), "completed");
    model.verify(tools.authorization);
    assert.deepEqual(received, [proposal]);
    assert.deepEqual(replies, ["Done"]);
    console.log("Pi returned the synthetic CV through the sole advertised tool.");
    await stopActive(model, local, turn, selected);
    assert.deepEqual(received, [proposal]);
    await checkFiles(root, tools.authorization);
    console.log("No saved transcript, CV or tool credential in the run folder.");
  } finally {
    await tools.stop();
    await model.stop();
  }
}

async function withoutServer(root: string, program: string) {
  const cwd = join(root, "missing");
  await mkdir(cwd);
  const model = await scriptedModel(proposal, undefined, "pi");
  try {
    const turn = {
      cwd,
      ...importTurn([{ name: file, text: "Sample Example" }]),
      server: { url: model.baseURL, authorization: "Bearer synthetic", toolTimeoutSec: 60 },
    };
    const selected = { provider: "sample", id: "scripted" };
    const command = await piCommand({ program, path: process.env["PATH"] ?? "" }, cwd, {
      turn,
      selected,
    });
    assert.equal(
      execFileSync(program, ["--version"], { cwd, env: command.env, encoding: "utf8" }).trim(),
      "1.10.0",
    );
    await rm(join(command.env.PI_CODING_AGENT_DIR, "mcp.json"));
    const local = await localModel(command, model.baseURL);
    const end = await Effect.runPromise(
      runPi(local, turn, selected).pipe(Effect.result, Effect.timeout("30 seconds")),
    );
    assert.equal(model.received(), 0, "A prompt reached the model without ApplyCalm's tools");
    assert.ok(Result.isFailure(end));
    console.log("Missing tool server stopped Pi before the model received any request.");
  } finally {
    await model.stop();
  }
}

const program = process.argv[2];
assert.ok(program);
const runs = resolve(import.meta.dirname, "../tests/runs");
await mkdir(runs, { recursive: true });
const root = await mkdtemp(join(runs, "pi-"));
try {
  await withoutServer(root, resolve(program));
  await trial(root, resolve(program));
  await checkJob(root, resolve(program));
  await checkInventory(root, resolve(program));
} finally {
  await rm(root, { recursive: true, force: true });
}
