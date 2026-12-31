// Runs storage-test.ts and failing-test.ts under three runners and prints one
// line per run. A failed storage run or a missing control result gives exit 1.
//   bun run.ts
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { env, exit } from "node:process";
import { fileURLToPath } from "node:url";
import { bunTestEnv, expected, nodeTestArgs } from "./control.ts";

const here = dirname(fileURLToPath(import.meta.url));
// The electron package downloads its binary on first use. Its default cache is
// ~/Library/Caches/electron, outside this folder.
env["electron_config_cache"] ??= join(here, "runs", "electron-cache");
const electron: string = createRequire(import.meta.url)("electron");

type Runner = {
  name: string;
  reporter: "bun" | "node";
  command: (file: string) => [string, string[], NodeJS.ProcessEnv];
};

const runners: Runner[] = [
  {
    name: "bun test",
    reporter: "bun",
    command: (file) => ["bun", ["test", `./${file}`], bunTestEnv(file, env)],
  },
  {
    name: "Electron's Node, --test",
    reporter: "node",
    command: (file) => [electron, nodeTestArgs(file), { ...env, ELECTRON_RUN_AS_NODE: "1" }],
  },
  {
    name: "Electron's main process",
    reporter: "node",
    command: (file) => [electron, ["main.ts", file], env],
  },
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
    const result = spawnSync(command, args, {
      cwd: here,
      env: runEnv,
      encoding: "utf8",
      timeout: 90_000,
    });
    const ms = Math.round(performance.now() - started);
    const ok = expected(result, shouldPass, runner.reporter);
    if (!ok) wrong++;
    const verdict = ok ? "as expected" : "NOT as expected";
    const why =
      !ok && !shouldPass && result.status === 1
        ? ' (expected "passes" to pass and "fails on purpose" to fail on 1 !== 2)'
        : "";
    console.log(
      `${runner.name}, ${file}: exit ${result.status ?? result.signal}, ${ms} ms, ${verdict}${why}`,
    );
  }
}
exit(wrong === 0 ? 0 : 1);
