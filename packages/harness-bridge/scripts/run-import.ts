// Runs one CV import turn through Codex as the harness, end to end, against a scripted model that
// calls the import tool. A person runs it by hand, to see the Codex harness work:
//   bun packages/harness-bridge/scripts/run-import.ts
// Codex runs from a stand-in home inside the repository, signed in with a made-up key, and its
// model is the scripted one on this machine, so no real model is called.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { CLIENT_INFO, initialize, makeCodexClient } from "../src/codex/client.ts";
import { codexHarness } from "../src/codex/harness.ts";
import { startCodex } from "../src/codex/process.ts";
import { providerAt } from "../src/codex/provider.ts";
import { importTurn } from "../src/tools/import-task.ts";
import type { ImportProposal } from "../src/tools/import.ts";
import { startImportTools } from "../src/tools/server.ts";
import { installedCodex, standInEnv } from "./codex/recording.ts";
import { startScriptedModel } from "./codex/scripted-model.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILE = {
  name: "rana-support.pdf",
  text: "Rana Example\nSupport engineer, Orchard Lane, 2021",
};
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE.name,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: ["orchard"],
    },
  ],
  entries: [
    {
      id: "orchard",
      type: "role",
      org: "Orchard Lane",
      title: "Support engineer",
      startDate: "2021",
      endDate: null,
      bullets: [],
      skills: [],
      files: [FILE.name],
    },
  ],
};

const root = join(import.meta.dirname, "..", "tests", "runs", "codex-import");
const home = join(root, "home");
const run = join(root, "run");
rmSync(root, { recursive: true, force: true });
for (const folder of [join(home, ".codex"), run]) mkdirSync(folder, { recursive: true });
const env = standInEnv(home);
installedCodex(env);

const model = await startScriptedModel([
  {
    id: "propose",
    kind: "function",
    name: (offered) => offered.find((name) => name.endsWith("ac_profile_import_propose")) ?? "",
    args: PROPOSAL,
  },
]);
const address = `${model.url}/v1`;
writeFileSync(
  join(home, ".codex", "config.toml"),
  `openai_base_url = ${JSON.stringify(address)}\n`,
);
await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const transport = yield* startCodex({
        program: "codex",
        args: ["app-server"],
        cwd: run,
        env,
      });
      const client = yield* makeCodexClient(transport);
      yield* initialize(client, CLIENT_INFO);
      const login = { type: "apiKey", apiKey: "not-a-secret" };
      yield* client.request("account/login/start", login, Schema.Unknown);
    }),
  ),
);

const received: ImportProposal[] = [];
const tools = await startImportTools({ files: [FILE.name], propose: (p) => received.push(p) });
const confirmedProvider = Effect.runSync(providerAt({ name: null, address }));
const harness = codexHarness({ program: "codex", env, confirmedProvider });
const server = { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 };
// The scripted model acts only on a request that carries this marker.
const turn = importTurn([FILE]);
const status = await Effect.runPromise(
  harness.runTurn({ ...turn, task: `${turn.task}\nAPPLYCALM_TASK`, cwd: run, server }),
);
await tools.stop();
await model.stop();

const sawText = model.requests.some((request) => request.text.includes("Orchard Lane, 2021"));
console.log({
  status,
  proposals: received.length,
  sawText,
  outputs: model.requests.at(-1)?.outputs,
  offered: model.requests.filter((r) => r.main).map((r) => r.offered),
  requests: model.requests.length,
});
if (status !== "completed" || received.length !== 1 || !sawText)
  throw new Error("The import turn did not run as it should");
assert.deepEqual(received, [PROPOSAL]);
console.log("The import turn ran through Codex and handed back one proposal.");
