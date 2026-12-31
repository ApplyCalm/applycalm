// One round trip with a real model, from the person's own ~/.codex as it is, under the lockdown.
//   bun run real-run.ts
// Plants nothing, signs in to nothing and sets no model address: Codex uses the sign-in already in
// ~/.codex. It stops before any turn unless that sign-in is a ChatGPT one. The person's config
// values stay out of every log; only counts and file names are recorded.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { env as parentEnv } from "node:process";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Layer, Queue } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as CodexClient from "./codex-app-server/client.ts";
import type { CodexAppServerProtocolLogEvent } from "./codex-app-server/protocol.ts";
import {
  APPLYCALM_PROMPT,
  APPROVAL_POLICY,
  launchConfig,
  MODEL,
  noBuiltInTools,
  threadConfig,
} from "./scenarios.ts";
import { runDirectory } from "./run-scope.ts";
import { startToolServer } from "./tool-server.ts";

type Json = any;
type Client = CodexClient.CodexAppServerClient["Service"];

const TURN_SECONDS = 180;
// No request to Codex has a deadline of its own, so the whole run gets one. Codex is stopped
// when it passes, and the report is still written.
const RUN_SECONDS = 300;
const PING_TEXT = "hello from the real run";
const TASK = `Call the ac_ping tool once with the text "${PING_TEXT}". Then reply with the one word: done.`;

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "runs", "real");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });
const mcpLog = join(root, "mcp-applycalm.jsonl");
const wireLog = join(root, "app-server-methods.jsonl");
const codexHome = join(homedir(), ".codex");
const result: Json = { model: MODEL };

interface FileState {
  size: number;
  mtimeMs: number;
}

function snapshot(dir: string): Map<string, FileState> {
  const files = new Map<string, FileState>();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    // The person's other Codex sessions write here too, so a lock file can go between the two calls.
    const stat = statSync(path, { throwIfNoEntry: false });
    if (stat) files.set(path.slice(dir.length + 1), { size: stat.size, mtimeMs: stat.mtimeMs });
  }
  return files;
}

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

function compare(before: Map<string, FileState>, after: Map<string, FileState>) {
  const added = [...after.keys()].filter((f) => !before.has(f));
  const removed = [...before.keys()].filter((f) => !after.has(f));
  const changed = [...after.entries()]
    .filter(([f, s]) => {
      const old = before.get(f);
      return old !== undefined && (old.size !== s.size || old.mtimeMs !== s.mtimeMs);
    })
    .map(([f]) => f);
  return { added, removed, changed };
}

// The process gets these and nothing else from the parent, so no key or address leaks in.
const codexEnv = {
  PATH: parentEnv.PATH ?? "",
  HOME: homedir(),
  TMPDIR: tmpdir(),
  LANG: "en_US.UTF-8",
};

const catalogFile = join(root, "applycalm-catalog.json");
const dump = spawnSync("codex", ["debug", "models", "--bundled"], {
  env: codexEnv,
  encoding: "utf8",
});
if (dump.status !== 0) throw new Error(`codex debug models failed: ${dump.stderr}`);
const entry = JSON.parse(dump.stdout).models.find((m: Json) => m.slug === MODEL);
if (!entry) throw new Error(`no catalog entry for ${MODEL}`);
writeFileSync(catalogFile, JSON.stringify({ models: [noBuiltInTools(entry)] }, null, 2));
result.codex = spawnSync("codex", ["--version"], { env: codexEnv, encoding: "utf8" }).stdout.trim();

const before = snapshot(codexHome);
// Codex runs without a config.toml too, so a missing one is recorded as null, never created.
const configToml = join(codexHome, "config.toml");
const configState = () => (existsSync(configToml) ? sha256(configToml) : null);
const configBefore = configState();
const tools = await startToolServer(mcpLog, join(root, "never-answered"));

const configArgs = (config: Record<string, Json>) =>
  Object.entries(config).flatMap(([key, value]) => ["-c", `${key}=${JSON.stringify(value)}`]);

// Method names and ids only: config/read, skills/list and account/read carry the person's data.
function logMethod(event: CodexAppServerProtocolLogEvent) {
  const payload: Json = event.payload;
  const line = {
    direction: event.direction,
    stage: event.stage,
    method: typeof payload?.method === "string" ? payload.method : undefined,
    id: payload?.id,
  };
  return Effect.sync(() => appendFileSync(wireLog, JSON.stringify(line) + "\n"));
}

const serverRequests: Json[] = [];
const items: Json[] = [];
const errors: Json[] = [];

function acceptOnce(payload: Json): Json {
  const content: Record<string, Json> = {};
  for (const [key, field] of Object.entries<Json>(payload.requestedSchema?.properties ?? {})) {
    const options: string[] = (field.oneOf ?? [])
      .map((o: Json) => o.const)
      .concat(field.enum ?? []);
    const once = options.find((v) => /^(?:once|accept|approve|allow)/i.test(v.trim()));
    if (once !== undefined) content[key] = once;
    else if (field.default != null) content[key] = field.default;
  }
  return { action: "accept", content };
}

const record = <A>(method: string, payload: Json, answer: A) => {
  serverRequests.push({ method, server: payload.serverName, answer });
  return Effect.succeed(answer);
};

// The same answers as the probe: ApplyCalm's own elicitations allowed once, the rest refused.
const listen = (client: Client) =>
  Effect.gen(function* () {
    yield* client.handleServerRequest("mcpServer/elicitation/request", (payload) =>
      record(
        "mcpServer/elicitation/request",
        payload,
        payload.serverName === "applycalm" ? acceptOnce(payload) : { action: "decline" },
      ),
    );
    yield* client.handleServerRequest("item/commandExecution/requestApproval", (payload) =>
      record("item/commandExecution/requestApproval", payload, { decision: "decline" as const }),
    );
    yield* client.handleServerRequest("item/fileChange/requestApproval", (payload) =>
      record("item/fileChange/requestApproval", payload, { decision: "decline" as const }),
    );
    yield* client.handleServerRequest("item/permissions/requestApproval", (payload) =>
      record("item/permissions/requestApproval", payload, { permissions: {} }),
    );
    yield* client.handleServerRequest("item/tool/requestUserInput", (payload) =>
      record("item/tool/requestUserInput", payload, { answers: {} }),
    );
    yield* client.handleServerNotification("item/completed", (payload) =>
      Effect.sync(() => {
        const item: Json = payload.item;
        items.push({
          type: item.type,
          status: item.status,
          tool: item.tool,
          server: item.server,
          text: item.type === "agentMessage" ? item.text : undefined,
        });
      }),
    );
    yield* client.handleServerNotification("error", (payload: Json) =>
      Effect.sync(() => errors.push({ message: payload.error?.message, retry: payload.willRetry })),
    );
    yield* client.handleServerNotification("thread/tokenUsage/updated", (payload: Json) =>
      Effect.sync(() => {
        result.tokenUsage = payload.tokenUsage?.total ?? payload.tokenUsage;
      }),
    );
  });

const startThread = (client: Client, run: string) =>
  Effect.gen(function* () {
    const config: Json = yield* client.request("config/read", { cwd: run, includeLayers: false });
    const skills = yield* client.request("skills/list", { cwds: [run] });
    const userServers = Object.keys(config.config.mcp_servers ?? {});
    const userSkills = skills.data.flatMap((e) => e.skills.map((skill) => skill.name));
    result.userSetup = { servers: userServers.length, skills: userSkills.length };
    const applycalm = { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 };
    const thread = yield* client.request("thread/start", {
      cwd: run,
      model: MODEL,
      baseInstructions: APPLYCALM_PROMPT,
      developerInstructions: "",
      approvalPolicy: APPROVAL_POLICY,
      approvalsReviewer: "user",
      sandbox: "read-only",
      ephemeral: true,
      config: threadConfig({ userServers, userSkills, applycalm }),
    });
    return thread.thread.id;
  });

const roundTrip = (client: Client, completed: Queue.Queue<Json>, run: string) =>
  Effect.gen(function* () {
    const threadId = yield* startThread(client, run);
    result.threadId = threadId;
    const started = yield* client.request("turn/start", {
      threadId,
      effort: "low",
      input: [{ type: "text", text: TASK }],
    });
    const turnId = started.turn.id;
    const waitTurn = (): Effect.Effect<Json> =>
      Queue.take(completed).pipe(
        Effect.flatMap((turn: Json) => (turn.id === turnId ? Effect.succeed(turn) : waitTurn())),
      );
    const turn = yield* waitTurn().pipe(
      Effect.timeoutOrElse({
        duration: `${TURN_SECONDS} seconds`,
        orElse: () =>
          client
            .request("turn/interrupt", { threadId, turnId })
            .pipe(Effect.as({ status: `no answer in ${TURN_SECONDS} s, interrupted` })),
      }),
    );
    result.turn = { status: turn.status, error: turn.error?.message };
  });

const program = Effect.gen(function* () {
  // The model sees this path. Keep it outside the repository and free of the person's name.
  const run = yield* runDirectory(tmpdir());
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const handle = yield* spawner.spawn(
    ChildProcess.make("codex", ["app-server", ...configArgs(launchConfig(catalogFile))], {
      cwd: run,
      env: codexEnv,
      extendEnv: false,
      shell: false,
      forceKillAfter: "3 seconds",
    }),
  );
  const context = yield* Layer.build(
    CodexClient.layerChildProcess(handle, {
      logIncoming: true,
      logOutgoing: true,
      logger: logMethod,
    }),
  );
  const client = yield* Effect.service(CodexClient.CodexAppServerClient).pipe(
    Effect.provide(context),
  );
  const completed = yield* Queue.unbounded<Json>();
  yield* client.handleServerNotification("turn/completed", (payload) =>
    Queue.offer(completed, payload.turn).pipe(Effect.asVoid),
  );
  yield* listen(client);
  yield* client.request("initialize", {
    clientInfo: { name: "codex_lockdown_spike", title: "Codex lockdown spike", version: "0.0.0" },
    capabilities: { experimentalApi: true, optOutNotificationMethods: null },
  });
  yield* client.notify("initialized", undefined);
  // Reads the sign-in already there. No login call: it would replace the person's auth.json.
  const account: Json = yield* client.request("account/read", { refreshToken: false });
  result.account = {
    type: account.account?.type ?? null,
    requiresOpenaiAuth: account.requiresOpenaiAuth,
  };
  if (account.account?.type !== "chatgpt") {
    result.stopped = "the sign-in in ~/.codex is not a ChatGPT one, so no turn was sent";
    return;
  }
  yield* roundTrip(client, completed, run);
});

const exit = await Effect.runPromiseExit(
  Effect.scoped(program).pipe(
    Effect.timeoutOrElse({
      duration: `${RUN_SECONDS} seconds`,
      orElse: () =>
        Effect.fail(new Error(`no result from Codex in ${RUN_SECONDS} s; Codex was stopped`)),
    }),
    Effect.provide(NodeServices.layer),
  ),
);
result.exit = Exit.isSuccess(exit) ? "success" : Cause.pretty(exit.cause);
await tools.stop();

const files = compare(before, snapshot(codexHome));
Object.assign(result, {
  errors,
  items,
  serverRequests,
  mcpCalls: existsSync(mcpLog)
    ? readFileSync(mcpLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
    : [],
  toolServerRefused: tools.refused(),
  codexHome: {
    configTomlChanged: configState() !== configBefore,
    added: files.added,
    removed: files.removed,
    changed: files.changed,
    // Files to remove afterwards, by hand: only new ones that name this run's thread.
    addedForThisThread: files.added.filter((f) => result.threadId && f.includes(result.threadId)),
  },
});
writeFileSync(join(root, "result.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
