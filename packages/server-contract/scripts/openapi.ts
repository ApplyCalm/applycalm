// Writes openapi.json from the contract, for a reader and for the diff of a change to it.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { OpenApi } from "effect/http-api";
import { Api } from "../src/api.ts";

const root = join(import.meta.dirname, "..", "..", "..");
const file = join(import.meta.dirname, "..", "openapi.json");
writeFileSync(file, JSON.stringify(OpenApi.fromApi(Api)));
const written = spawnSync(join(root, "node_modules", ".bin", "oxfmt"), [file], {
  cwd: root,
  stdio: "inherit",
});
process.exitCode = written.status ?? 1;
