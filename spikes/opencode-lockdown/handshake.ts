// Step 1: does `opencode acp` honour a per-run config, or attach to the user's
// shared background service? Initialize + session/new only. No model call.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { handshake, processListing } from "./commands.ts";
import { AcpConnection } from "./acp.ts";

const root = join(import.meta.dir, "runs", "handshake");
rmSync(root, { recursive: true, force: true });
const configDir = join(root, "config");
const runDir = join(root, "run");
mkdirSync(configDir, { recursive: true });
mkdirSync(runDir, { recursive: true });

writeFileSync(
  join(configDir, "opencode.json"),
  JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      model: "applycalm-fake/scripted",
      default_agent: "applycalm",
      provider: {
        "applycalm-fake": {
          npm: "@ai-sdk/openai-compatible",
          name: "ApplyCalm scripted model",
          options: { baseURL: "http://127.0.0.1:9/v1", apiKey: "not-a-secret" },
          models: { scripted: { name: "scripted" } },
        },
      },
      agent: {
        applycalm: {
          mode: "primary",
          description: "ApplyCalm locked agent",
          prompt: "APPLYCALM_PROMPT_MARKER",
          permission: { "*": "deny" },
        },
      },
    },
    null,
    2,
  ),
);

const variant = process.argv[2] ?? "plain"; // plain | standalone-root
const args = variant === "standalone-root" ? ["--standalone", "acp"] : ["acp"];

const env: Record<string, string> = {
  PATH: process.env.PATH!,
  HOME: process.env.HOME!,
  TMPDIR: process.env.TMPDIR ?? "/tmp",
  USER: process.env.USER ?? "",
  LANG: "en_US.UTF-8",
  OPENCODE_CONFIG_DIR: configDir,
  OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  OPENCODE_DISABLE_CLAUDE_CODE: "1",
  OPENCODE_DISABLE_AUTOUPDATE: "1",
};

function ps() {
  try {
    return processListing(spawnSync("pgrep", ["-fl", "opencode"], { encoding: "utf8" }));
  } catch (error) {
    process.exitCode = 1;
    return `unavailable (${String(error)})`;
  }
}
console.log("opencode processes before:\n" + ps());

const conn = new AcpConnection({
  command: "opencode",
  args,
  cwd: runDir,
  env,
  wireLog: join(root, "wire.jsonl"),
  onRequest: async (method, params) => {
    console.log("agent -> client request:", method, JSON.stringify(params).slice(0, 300));
    if (method === "session/request_permission") return { outcome: { outcome: "cancelled" } };
    throw new Error(`unsupported: ${method}`);
  },
  onNotification: (method, params) => {
    console.log("notification:", method, JSON.stringify(params).slice(0, 300));
  },
});

try {
  if (await handshake(conn, runDir)) console.log("opencode processes during:\n" + ps());
} finally {
  await conn.close();
  await Bun.sleep(1500);
  console.log("opencode processes after:\n" + ps());
}
