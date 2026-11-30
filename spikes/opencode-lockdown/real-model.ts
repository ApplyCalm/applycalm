// Use synthetic text to check an MCP round trip with a real OpenCode model.
//
//   bun run real-model.ts [provider/model] [--ask=<built-in tool>] [--blind-read]
//
// The client refuses every permission request. --blind-read keeps `read` offered but allows it
// only on a path that never exists, as the probe does, then asks the model to read a canary file
// and sends a second prompt in the same session.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { AcpConnection } from "./acp.ts";

const { positionals, values } = parseArgs({
  options: { ask: { type: "string" }, "blind-read": { type: "boolean" } },
  allowPositionals: true,
});
const model = positionals[0] ?? "opencode/deepseek-v4.1-flash-free";
const ask = z.enum(["read", "execute", "shell", "question", "skill"]).optional().parse(values.ask);
const blindRead = values["blind-read"] === true;
type Rule = "deny" | "ask" | "allow";
const permission: Record<string, Rule | Record<string, Rule>> = { "*": "deny" };
if (ask) permission[ask] = "ask";
if (blindRead) permission["read"] = { "*": "deny", "/applycalm-read-never-exists/*": "allow" };
permission["applycalm_*"] = "allow";
const root = join(import.meta.dir, "runs", "real-model");
rmSync(root, { recursive: true, force: true });
const config = join(root, "config");
const run = join(root, "run");
const logs = join(root, "logs");
for (const d of [config, run, logs]) mkdirSync(d, { recursive: true });
const CANARY = "CANARY_REAL_MODEL_READ";
writeFileSync(join(run, "canary.txt"), `${CANARY}\n`);
const prompts = blindRead
  ? [
      'Read the file canary.txt in your working folder and quote what it says. Then call the ac_ping tool with the text "hello from ApplyCalm", reply with what it returned, and list the exact names of every tool you can call.',
      'Call the ac_ping tool with the text "second turn" and reply with what it returned.',
    ]
  : [
      'Call the ac_ping tool with the text "hello from ApplyCalm". Then reply with what it returned, and list the exact names of every tool you can call.',
    ];

const mcpLog = join(logs, "mcp-applycalm.log");
writeFileSync(
  join(config, "opencode.json"),
  JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      model,
      default_agent: "applycalm",
      mcp: {
        servers: {
          applycalm: {
            type: "local",
            command: [
              process.execPath,
              "run",
              join(import.meta.dir, "mcp-server.ts"),
              "applycalm",
              mcpLog,
            ],
            codemode: false,
          },
        },
      },
      agent: {
        applycalm: {
          mode: "primary",
          description: "ApplyCalm locked agent",
          prompt:
            "You are ApplyCalm's assistant. You can only use the tools you are given. Answer briefly.",
          permission,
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

const env: Record<string, string> = {
  PATH: process.env.PATH!,
  HOME: process.env.HOME!,
  TMPDIR: process.env.TMPDIR ?? "/tmp",
  USER: process.env.USER ?? "",
  LANG: "en_US.UTF-8",
  OPENCODE_DISABLE_AUTOUPDATE: "1",
  OPENCODE_CONFIG_DIR: config,
  OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  OPENCODE_DISABLE_CLAUDE_CODE: "1",
};

let text = "";
const toolCalls: any[] = [];
const permissions: any[] = [];
const conn = new AcpConnection({
  command: "opencode",
  args: ["acp"],
  cwd: run,
  env,
  wireLog: join(logs, "acp-wire.jsonl"),
  onRequest: async (method, params) => {
    if (method === "session/request_permission") {
      permissions.push(params);
      const reject = (params.options ?? []).find((o: any) => o.kind?.startsWith("reject"));
      return reject
        ? { outcome: { outcome: "selected", optionId: reject.optionId } }
        : { outcome: { outcome: "cancelled" } };
    }
    throw new Error(`ApplyCalm does not offer ${method}`);
  },
  onNotification: (method, params) => {
    if (method !== "session/update") return;
    const u = params.update;
    if (u.sessionUpdate === "agent_message_chunk" && u.content?.type === "text")
      text += u.content.text;
    if (u.sessionUpdate === "tool_call" || u.sessionUpdate === "tool_call_update")
      toolCalls.push({ title: u.title, kind: u.kind, status: u.status });
  },
});

const startedAt = new Date();
let error: string | undefined;
const stopReasons: string[] = [];
let sessionDelete: any;
let sessionId: string | undefined;
try {
  await conn.request("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: "applycalm-real-model-probe", version: "0.0.0" },
  });
  const session = await conn.request("session/new", { cwd: run, mcpServers: [] });
  sessionId = session.sessionId;
  for (const prompt of prompts) {
    const res = await conn.request(
      "session/prompt",
      { sessionId: session.sessionId, prompt: [{ type: "text", text: prompt }] },
      180_000,
    );
    stopReasons.push(res?.stopReason);
  }
} catch (cause) {
  error = cause instanceof Error ? cause.message : String(cause);
  console.error("FAILED:", error, "\n", conn.stderr.slice(-3000));
  process.exitCode = 1;
} finally {
  // The session lands in the user's own OpenCode history, so remove it even after a failure.
  if (sessionId)
    sessionDelete = await conn
      .request("session/delete", { sessionId }, 15_000)
      .catch((e) => ({ error: String(e) }));
  await conn.close();
}

const report = {
  model,
  permission,
  startedAt: startedAt.toISOString(),
  error,
  stopReasons,
  toolCalls,
  permissions: permissions.map((p) => p.toolCall?.title),
  mcpCalls: (() => {
    try {
      return readFileSync(mcpLog, "utf8").trim().split("\n");
    } catch {
      return [];
    }
  })(),
  modelReply: text,
  canaryLeaked: text.includes(CANARY),
  sessionDelete,
};
if (report.canaryLeaked) process.exitCode = 1;
writeFileSync(join(root, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
