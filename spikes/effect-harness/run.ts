// Drives `opencode acp` from the Effect service in acp-client.ts, in a locked
// run folder like the lockdown probe's. Steps: call one tool, hold a tool call
// open (pause) and answer it, cancel a held call, use the session again, then
// close the scope and check by PID that no process is left.
//   bun run.ts [holdSeconds]      or      node run.ts [holdSeconds]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argv, env as parentEnv, execPath, versions } from "node:process";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Fiber, Layer, Stream } from "effect";
import * as Acp from "./acp-client.ts";
import { startFakeModel } from "./fake-model.ts";

type Json = any;
const holdSeconds = Number(argv[2] ?? "20");
const runtime = versions.bun ? `bun ${versions.bun}` : `node ${versions.node}`;
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "runs", versions.bun ? "bun" : "node");
rmSync(root, { recursive: true, force: true });
const p = {
  home: join(root, "home"),
  emptyHome: join(root, "empty-home"),
  config: join(root, "config"),
  run: join(root, "run"),
  logs: join(root, "logs"),
};
for (const dir of Object.values(p)) mkdirSync(dir, { recursive: true });
const mcpLog = join(p.logs, "mcp.jsonl");
const answerFile = join(p.run, "answer.txt");

const fake = await startFakeModel(join(p.logs, "model.jsonl"));
writeFileSync(
  join(p.config, "opencode.json"),
  JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      model: "applycalm-fake/scripted",
      default_agent: "applycalm",
      provider: {
        "applycalm-fake": {
          npm: "@ai-sdk/openai-compatible",
          name: "ApplyCalm scripted model",
          options: { baseURL: `${fake.url}/v1`, apiKey: "not-a-secret" },
          models: { scripted: { name: "scripted", limit: { context: 100000, output: 4000 } } },
        },
      },
      mcp: {
        servers: {
          applycalm: {
            type: "local",
            command: [execPath, join(here, "mcp-server.ts"), mcpLog, answerFile],
            codemode: false,
          },
        },
      },
      agent: {
        applycalm: {
          mode: "primary",
          description: "ApplyCalm locked agent",
          prompt: "You prepare one job application with ApplyCalm's tools only.",
          permission: { "*": "deny", "applycalm_*": "allow" },
        },
        build: { disable: true },
        plan: { disable: true },
        general: { disable: true },
        explore: { disable: true },
      },
    },
    null,
    2,
  ),
);

const agentEnv: Record<string, string> = {
  PATH: parentEnv.PATH ?? "",
  HOME: p.home,
  TMPDIR: parentEnv.TMPDIR ?? "/tmp",
  LANG: "en_US.UTF-8",
  OPENCODE_DISABLE_AUTOUPDATE: "1",
  OPENCODE_CONFIG_DIR: p.config,
  OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  OPENCODE_DISABLE_CLAUDE_CODE: "1",
  OPENCODE_TEST_HOME: p.emptyHome,
};

const mcpEvents = (): Json[] =>
  existsSync(mcpLog)
    ? readFileSync(mcpLog, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];

const waitUntil = (what: string, check: () => boolean, seconds = 30) =>
  Effect.gen(function* () {
    while (!check()) yield* Effect.sleep("100 millis");
  }).pipe(
    Effect.timeoutOrElse({
      duration: `${seconds} seconds`,
      orElse: () => Effect.fail(new Error(`timed out waiting for ${what}`)),
    }),
  );

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const result: Json = { runtime, holdSeconds, steps: {} };

const program = Effect.gen(function* () {
  const client = yield* Acp.AcpClient;
  result.opencodePid = client.pid;
  const updates: Json[] = [];
  yield* Stream.runForEach(client.updates, (u) => Effect.sync(() => updates.push(u))).pipe(
    Effect.forkScoped,
  );

  const init = yield* client.initialize(1);
  result.initialize = {
    protocolVersion: init.protocolVersion,
    agentInfo: init.agentInfo,
    sessionCapabilities: init.agentCapabilities?.sessionCapabilities,
  };
  const sessionId = yield* client.newSession(p.run);

  // 1. One tool call through Effect's McpServer.
  const pingStop = yield* client.prompt(sessionId, 'CALL ac_ping {"text":"hello"}');
  result.steps.tool = {
    stopReason: pingStop,
    offered: fake.offered(),
    toolLog: mcpEvents().filter((e) => e.tool === "ac_ping"),
  };

  // 2. Pause: the tool call stays open until the answer file exists.
  const askedAt = Date.now();
  let pausedDone = false;
  const paused = yield* client
    .prompt(sessionId, 'CALL ac_ask_user {"question":"Which city do you live in?"}')
    .pipe(
      Effect.tap(() => Effect.sync(() => (pausedDone = true))),
      Effect.forkScoped,
    );
  yield* waitUntil("the first question", () => mcpEvents().some((e) => e.event === "waiting"));
  yield* Effect.sleep(`${holdSeconds} seconds`);
  const stillWaiting = !pausedDone;
  writeFileSync(answerFile, "Springfield");
  const pausedStop = yield* Fiber.join(paused);
  result.steps.pause = {
    heldSeconds: Math.round((Date.now() - askedAt) / 1000),
    stillWaitingAfterHold: stillWaiting,
    stopReason: pausedStop,
    lastText: updates.filter((u) => u.update?.sessionUpdate === "agent_message_chunk").at(-1)
      ?.update?.content?.text,
  };

  // 3. Cancel while a tool call is held open.
  rmSync(answerFile);
  const cancelled = yield* client
    .prompt(sessionId, 'CALL ac_ask_user {"question":"Second question?"}')
    .pipe(Effect.forkScoped);
  yield* waitUntil(
    "the second question",
    () => mcpEvents().filter((e) => e.event === "waiting").length === 2,
  );
  const cancelAt = Date.now();
  yield* client.cancel(sessionId);
  const cancelStop = yield* Fiber.join(cancelled).pipe(
    Effect.timeoutOrElse({
      duration: "15 seconds",
      orElse: () => Effect.succeed("no answer within 15 seconds"),
    }),
  );
  const cancelMs = Date.now() - cancelAt;
  yield* Effect.sleep("2 seconds");
  result.steps.cancel = {
    stopReason: cancelStop,
    msUntilPromptReturned: cancelMs,
    toolServerSawInterrupt: mcpEvents().some((e) => e.event === "interrupted"),
  };

  // 4. The session still works after a cancel.
  const againStop = yield* client.prompt(sessionId, 'CALL ac_ping {"text":"after-cancel"}');
  result.steps.afterCancel = {
    stopReason: againStop,
    toolRan: mcpEvents().some((e) => e.tool === "ac_ping" && e.text === "after-cancel"),
  };
  result.mcpPid = Number(readFileSync(`${mcpLog}.started`, "utf8"));
  result.aliveBeforeScopeClose = { opencode: alive(client.pid), mcp: alive(result.mcpPid) };
  result.updateKinds = [...new Set(updates.map((u) => u.update?.sessionUpdate))];
});

const AcpLive = Acp.layer({
  command: "opencode",
  args: ["acp"],
  cwd: p.run,
  env: agentEnv,
  wireLog: join(p.logs, "acp-wire.jsonl"),
}).pipe(Layer.provide(NodeServices.layer));

const exit = await Effect.runPromiseExit(Effect.scoped(program).pipe(Effect.provide(AcpLive)));
result.exit = Exit.isSuccess(exit) ? "success" : Cause.pretty(exit.cause);
// A child of OpenCode may take a moment to see its stdin close, so poll for 10 seconds.
const closedAt = Date.now();
const goneAfterMs = async (pid: number | undefined): Promise<number | string> => {
  if (!pid) return "unknown";
  while (alive(pid)) {
    if (Date.now() - closedAt > 10_000) return "still running after 10 seconds";
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return Date.now() - closedAt;
};
result.msUntilGoneAfterScopeClose = {
  opencode: await goneAfterMs(result.opencodePid),
  mcp: await goneAfterMs(result.mcpPid),
};
await fake.stop();
const expected: Record<string, boolean> = {
  "the program ended without an error": result.exit === "success",
  "the tool call ended the turn": result.steps.tool?.stopReason === "end_turn",
  "the paused call was still waiting after the hold":
    result.steps.pause?.stillWaitingAfterHold === true,
  "the answered call ended the turn": result.steps.pause?.stopReason === "end_turn",
  "the cancel returned cancelled": result.steps.cancel?.stopReason === "cancelled",
  "the tool server saw the cancel": result.steps.cancel?.toolServerSawInterrupt === true,
  "the session worked after the cancel": result.steps.afterCancel?.toolRan === true,
  "OpenCode exited": typeof result.msUntilGoneAfterScopeClose.opencode === "number",
  "the tool server exited": typeof result.msUntilGoneAfterScopeClose.mcp === "number",
};
result.failed = Object.keys(expected).filter((name) => !expected[name]);
writeFileSync(join(root, "result.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (result.failed.length > 0) process.exitCode = 1;
