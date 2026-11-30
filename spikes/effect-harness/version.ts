// Asks `opencode acp` for each ACP protocol version and prints what it agrees to.
// It sends initialize only, so it needs no model and no config.
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { env as parentEnv } from "node:process";
import { fileURLToPath } from "node:url";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Layer } from "effect";
import * as Acp from "./acp-client.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "runs", "version");
rmSync(root, { recursive: true, force: true });
for (const dir of ["home", "empty-home", "config", "run"])
  mkdirSync(join(root, dir), { recursive: true });

const ask = (version: number) =>
  Effect.gen(function* () {
    const client = yield* Acp.AcpClient;
    const init = yield* client.initialize(version);
    return { asked: version, agreed: init.protocolVersion };
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Acp.layer({
        command: "opencode",
        args: ["acp"],
        cwd: join(root, "run"),
        env: {
          PATH: parentEnv.PATH ?? "",
          HOME: join(root, "home"),
          TMPDIR: parentEnv.TMPDIR ?? "/tmp",
          OPENCODE_DISABLE_AUTOUPDATE: "1",
          OPENCODE_CONFIG_DIR: join(root, "config"),
          OPENCODE_DISABLE_PROJECT_CONFIG: "1",
          OPENCODE_DISABLE_CLAUDE_CODE: "1",
          OPENCODE_TEST_HOME: join(root, "empty-home"),
        },
        wireLog: join(root, `wire-v${version}.jsonl`),
      }).pipe(Layer.provide(NodeServices.layer)),
    ),
  );

for (const version of [1, 2]) {
  const exit = await Effect.runPromiseExit(ask(version));
  console.log(
    Exit.isSuccess(exit) ? JSON.stringify(exit.value) : `v${version}: ${Cause.pretty(exit.cause)}`,
  );
}
