import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { waitForCue } from "./installation.ts";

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
  const hold = join(root, "hold-auth");
  if (existsSync(hold)) {
    const released = waitForCue(root, "released", 14_000);
    appendFileSync(join(root, "snapshot"), "");
    await released;
    if (existsSync(join(root, "fail-held"))) {
      log("failed");
      process.exit(1);
    }
  } else if (existsSync(join(root, "hold-second"))) {
    const released = waitForCue(root, "second-released", 14_000);
    appendFileSync(join(root, "second-snapshot"), "");
    await released;
  }
  console.log(JSON.stringify(accounts));
} else if (process.argv[3] === "acp") {
  const { replay } = await import("./replay.ts");
  await replay(root, log);
} else {
  if (existsSync(join(root, "hold-version"))) {
    appendFileSync(join(root, "checking-version"), "");
    await waitForCue(root, "version-released", 14_000);
  }
  console.log("opencode v2.6.1");
}
