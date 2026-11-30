// Delete the OpenCode sessions the probe left in the user's own session history.
// Only sessions whose working directory is inside this spike's runs/ folder are touched.
//   bun run cleanup-sessions.ts          list them
//   bun run cleanup-sessions.ts --delete delete them
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AcpConnection } from "./acp.ts";

const runsDir = join(import.meta.dir, "runs");
const tmp = join(runsDir, "_cleanup");
rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, "config"), { recursive: true });
writeFileSync(
  join(tmp, "config", "opencode.json"),
  JSON.stringify({ $schema: "https://opencode.ai/config.json" }),
);

const conn = new AcpConnection({
  command: "opencode",
  args: ["acp"],
  cwd: tmp,
  env: {
    PATH: process.env.PATH!,
    HOME: process.env.HOME!,
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    OPENCODE_CONFIG_DIR: join(tmp, "config"),
    OPENCODE_DISABLE_PROJECT_CONFIG: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "1",
  },
  wireLog: join(tmp, "wire.jsonl"),
  onRequest: async () => {
    throw new Error("not supported");
  },
  onNotification: () => {},
});

try {
  await conn.request("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo: { name: "applycalm-cleanup", version: "0" },
  });
  const mine: any[] = [];
  let cursor: string | undefined;
  do {
    const page = await conn.request("session/list", cursor ? { cursor } : {});
    for (const s of page.sessions ?? []) if (s.cwd?.startsWith(runsDir + "/")) mine.push(s);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  console.log(mine.map((s) => `${s.sessionId}  ${s.cwd}  ${s.title ?? ""}`).join("\n") || "(none)");
  if (process.argv.includes("--delete")) {
    for (const s of mine) {
      await conn.request("session/delete", { sessionId: s.sessionId });
      console.log("deleted", s.sessionId);
    }
  }
} finally {
  await conn.close();
  rmSync(tmp, { recursive: true, force: true });
}
