// One short session with a real free OpenCode model, locked down, with ApplyCalm's MCP server
// declared in the run config (codemode off). Proves the tool round trip with a real model.
// Synthetic text only: free models may log what they receive.
//
//   bun run real-model.ts [provider/model]
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AcpConnection } from "./acp.ts";
import { callLog, modelSession } from "./commands.ts";

const model = process.argv[2] ?? "opencode/deepseek-v4.1-flash-free";
const root = join(import.meta.dir, "runs", "real-model");
rmSync(root, { recursive: true, force: true });
const config = join(root, "config");
const run = join(root, "run");
const logs = join(root, "logs");
for (const d of [config, run, logs]) mkdirSync(d, { recursive: true });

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

const { stopReason, failedRequest, sessionDelete } = await modelSession(conn, run);
const calls = callLog(mcpLog);
if (calls.mcpCalls === null) process.exitCode = 1;
const report = {
  model,
  stopReason,
  failedRequest,
  toolCalls,
  permissions: permissions.map((p) => p.toolCall?.title),
  ...calls,
  modelReply: text,
  sessionDelete,
};
writeFileSync(join(root, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
