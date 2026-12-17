// Run by hand on Electron's Node with an installed OpenCode. No provider account is needed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { importTurn } from "../src/tools/import-task.ts";
import { startImportTools } from "../src/tools/server.ts";
import { openCodeCommand } from "../src/opencode/lockdown.ts";
import { runAcp } from "../src/acp/client.ts";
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
    assert.equal(
      bytes.includes(authorization.slice(7)),
      false,
      "OpenCode saved the tool credential",
    );
  }
}

async function probe(root: string) {
  const cwd = join(root, "work");
  const home = join(root, "home");
  const config = join(home, ".config", "opencode");
  await mkdir(config, { recursive: true });
  await mkdir(cwd);
  await writeFile(join(config, "AGENTS.md"), "SYNTHETIC_GLOBAL_RULE");
  await writeFile(join(root, "AGENTS.md"), "SYNTHETIC_PROJECT_RULE");
  await writeFile(join(root, "opencode.json"), JSON.stringify({ default_agent: "build" }));
  const received: unknown[] = [];
  const model = await scriptedModel(proposal);
  const tools = await startImportTools({ files: [file], propose: (value) => received.push(value) });
  try {
    const turn = {
      cwd,
      ...importTurn([{ name: file, text: "Sample Example, Support engineer" }]),
      server: { ...tools, toolTimeoutSec: 3900 },
    };
    const selected = "sample/scripted";
    const command = await openCodeCommand(
      {
        program: "opencode",
        home,
        configDir: join(root, "config"),
        path: process.env["PATH"] ?? "",
      },
      turn,
      selected,
    );
    const version = execFileSync(command.program, ["--version"], {
      cwd,
      env: command.env,
      encoding: "utf8",
    }).trim();
    const configPath = join(command.env.OPENCODE_CONFIG_DIR, "opencode.json");
    const locked: unknown = JSON.parse(await readFile(configPath, "utf8"));
    assert.ok(locked && typeof locked === "object");
    await writeFile(configPath, JSON.stringify({ ...locked, providers: model.providers }));
    const ended = await Effect.runPromise(
      runAcp(command, turn, selected).pipe(Effect.timeout("60 seconds")),
    );
    assert.equal(ended, "completed");
    model.verify(tools.authorization);
    assert.deepEqual(received, [proposal]);
    assert.deepEqual(await readdir(cwd), []);
    await checkFiles(root, tools.authorization);
    console.log("OpenCode", version, "returned the synthetic CV through the sole advertised tool.");
  } finally {
    await tools.stop();
    await model.stop();
  }
}

async function searchProbe(root: string) {
  const model = await scriptedModel();
  const cwd = join(root, "search");
  await mkdir(cwd);
  try {
    const turn = {
      cwd,
      task: "/init Sample Shop support",
      prompt: "Find a posting",
      compactPrompt: "Find",
      found: () => Promise.reject(new Error("Invented search result")),
    };
    const configDir = join(root, "search-config");
    const command = await openCodeCommand(
      {
        program: "opencode",
        home: join(root, "home"),
        configDir,
        path: process.env["PATH"] ?? "",
      },
      turn,
      "sample/scripted",
    );
    const config = join(configDir, "opencode.json");
    const locked: unknown = JSON.parse(await readFile(config, "utf8"));
    assert.ok(locked && typeof locked === "object");
    await writeFile(config, JSON.stringify({ ...locked, providers: model.providers }));
    const ended = await Effect.runPromise(
      runAcp(command, turn, "sample/scripted").pipe(Effect.timeout("60 seconds")),
    );
    assert.equal(ended, "completed");
    model.verifySearch();
    console.log("Only websearch was available. The slash command stayed in the task.");
  } finally {
    await model.stop();
  }
}

async function checkCatalog(root: string) {
  const { inspectOpenCode } = await import("../src/opencode/probe.ts");
  const setup = { program: "opencode", home: join(root, "home"), path: process.env["PATH"] ?? "" };
  const direct = await Effect.runPromise(inspectOpenCode(setup, root, "direct"));
  assert.deepEqual(direct, []);
  const free = await Effect.runPromise(inspectOpenCode(setup, root, "free"));
  assert.ok(
    free.every(
      (item) =>
        item.id === "opencode/deepseek-v4.1-flash-free" ||
        item.id === "opencode/hy4-flash-free" ||
        item.id === "opencode/mimo-v2.6-flash-free",
    ),
  );
  console.log(
    "Signed out. Eligible free models:",
    free.map((item) => item.id),
  );
}

const runs = resolve(import.meta.dirname, "../tests/runs");
await mkdir(runs, { recursive: true });
const root = await mkdtemp(join(runs, "opencode-"));
try {
  await probe(root);
  await searchProbe(root);
  await checkCatalog(root);
} finally {
  await rm(root, { recursive: true, force: true });
}
