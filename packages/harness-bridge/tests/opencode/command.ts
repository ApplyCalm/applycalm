import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] ?? "";
const log = (method: string) => appendFileSync(join(root, "calls"), method + "\n");

// The two sign-in checks around a direct run need no ACP session or catalogue.
if (process.argv[3] === "auth") {
  const direct = { id: "openai", connections: [{ type: "credential", method: "key" }] };
  log("auth");
  const accounts = existsSync(join(root, "connected")) ? [direct] : [];
  if (existsSync(join(root, "duplicate")))
    direct.connections.push({ type: "credential", method: "key" });
  if (existsSync(join(root, "mistral")))
    accounts.push({ id: "mistral", connections: [{ type: "credential", method: "key" }] });
  console.log(JSON.stringify(accounts));
} else if (process.argv[3] === "acp") {
  const { replay } = await import("./replay.ts");
  await replay(root, log);
} else console.log("opencode v2.6.1");
