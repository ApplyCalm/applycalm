import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { jobTurn } from "../src/tools/job-task.ts";
import { serveTools, workspaceTools } from "../src/tools/server.ts";
import { runPi } from "../src/pi/client.ts";
import { piCommand } from "../src/pi/lockdown.ts";
import { scriptedModel } from "./scripted-model.ts";

const sourceUrl = "https://sample.example/jobs/7";
const record = {
  company: "Sample Shop",
  role: "Support",
  description: "Help customers.",
  language: "en",
};
const create = Effect.gen(function* () {
  const application = yield* addApplication({
    sourceUrl,
    company: null,
    roleTitle: null,
    location: null,
    status: "in_progress",
  });
  const run = yield* startRun(application, "pi");
  return { application, run };
});

export async function localModel(command: Awaited<ReturnType<typeof piCommand>>, baseUrl: string) {
  const dir = command.env.PI_CODING_AGENT_DIR;
  const packaged = process.argv[3];
  if (packaged) await copyFile(packaged, join(dir, "prompt.ts"));
  const sample = {
    baseUrl,
    api: "openai-completions",
    apiKey: "$SAMPLE_KEY",
    models: [{ id: "scripted", reasoning: true }],
  };
  await writeFile(join(dir, "models.json"), JSON.stringify({ providers: { sample } }));
  return { ...command, env: { ...command.env, SAMPLE_KEY: "synthetic" } };
}

export async function checkJob(root: string, program: string) {
  const cwd = join(root, "job");
  const folder = join(root, "workspace");
  await mkdir(cwd);
  await mkdir(folder);
  const scope = await Effect.runPromise(create.pipe(Effect.provide(storageLayer(folder))));
  const tools = await serveTools(workspaceTools({ ...scope, folder }));
  const model = await scriptedModel(record, undefined, "pi-job");
  try {
    const turn = {
      cwd,
      ...jobTurn(sourceUrl, { messages: [], newMessages: [], appLanguage: "ar" }),
      server: { ...tools, toolTimeoutSec: 120 },
    };
    const selected = { provider: "sample", id: "scripted" };
    const command = await piCommand({ program, path: process.env["PATH"] ?? "" }, cwd, {
      turn,
      selected,
    });
    const local = await localModel(command, model.baseURL);
    const end = await Effect.runPromise(
      runPi(local, turn, selected).pipe(Effect.timeout("60 seconds")),
    );
    assert.equal(end, "completed");
    model.verifyJob(tools.authorization);
    const jobs = await Effect.runPromise(
      listApplications.pipe(Effect.provide(storageLayer(folder))),
    );
    assert.deepEqual(
      jobs.map((j) => [j.company, j.roleTitle]),
      [[record.company, record.role]],
    );
    console.log(
      "Pi saved the synthetic linked job through the four workspace tools. No browser or profile.",
    );
  } finally {
    await tools.stop();
    await model.stop();
  }
}
