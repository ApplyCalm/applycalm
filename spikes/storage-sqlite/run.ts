// Runs storage-test.ts and failing-test.ts under three runners and prints one
// line per run. Exits with 1 when a storage run fails, or when the file that
// fails on purpose passes.
//   bun run.ts
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { env, exit } from "node:process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// The electron package downloads its binary on first use. Its default cache is
// ~/Library/Caches/electron, outside this folder.
env["electron_config_cache"] ??= join(here, "runs", "electron-cache");
const electron: string = createRequire(import.meta.url)("electron");

type Runner = { name: string; command: (file: string) => [string, string[], NodeJS.ProcessEnv] };

const runners: Runner[] = [
  { name: "bun test", command: (file) => ["bun", ["test", `./${file}`], env] },
  {
    name: "Electron's Node, --test",
    command: (file) => [electron, ["--test", file], { ...env, ELECTRON_RUN_AS_NODE: "1" }],
  },
  { name: "Electron's main process", command: (file) => [electron, ["main.ts", file], env] },
];
const files = [
  { file: "storage-test.ts", shouldPass: true },
  { file: "failing-test.ts", shouldPass: false },
];

let wrong = 0;
for (const runner of runners) {
  for (const { file, shouldPass } of files) {
    const [command, args, runEnv] = runner.command(file);
    const started = performance.now();
    const result = spawnSync(command, args, { cwd: here, env: runEnv, timeout: 90_000 });
    const ms = Math.round(performance.now() - started);
    // A timeout, a signal or a crash is never the expected result, even for the
    // file that fails on purpose. That file must end with exit 1.
    const expected = result.error === undefined && result.status === (shouldPass ? 0 : 1);
    const as = expected ? "as expected" : "NOT as expected";
    if (!expected) wrong++;
    console.log(`${runner.name}, ${file}: exit ${result.status ?? result.signal}, ${ms} ms, ${as}`);
  }
}
exit(wrong === 0 ? 0 : 1);
