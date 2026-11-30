// Starts Electron on main.ts and prints its result. Exits with 1 when a round
// fails, Electron fails, or the run takes longer than the time limit.
//   bun run.ts [rounds]
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { argv, env, exit } from "node:process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const rounds = argv[2] ?? "20";
if (!/^[1-9]\d*$/.test(rounds)) {
  console.error(`run.ts: rounds must be a whole number above 0, not "${rounds}"`);
  exit(1);
}
const resultFile = join(here, "runs", "electron", "result.json");
// A launch that dies before main.ts starts must not print the last run's result.
rmSync(resultFile, { force: true });
// The electron package downloads its binary on first use. Its default cache is
// ~/Library/Caches/electron, outside this folder.
env["electron_config_cache"] ??= join(here, "runs", "electron-cache");
const electronBinary: string = createRequire(import.meta.url)("electron");

const child = spawn(electronBinary, [join(here, "main.ts"), rounds], { stdio: "inherit" });
const limit = setTimeout(() => {
  console.error("run.ts: Electron took longer than 180 s and was stopped");
  child.kill("SIGKILL");
}, 180_000);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    child.kill("SIGKILL");
    exit(1);
  });
}

child.on("exit", (code, signal) => {
  clearTimeout(limit);
  if (!existsSync(resultFile)) {
    console.error(`run.ts: no result. Electron exited with ${code ?? signal}`);
    exit(1);
  }
  const result = JSON.parse(readFileSync(resultFile, "utf8"));
  const { rounds: perRound, ...summary } = result;
  console.log(JSON.stringify(summary, null, 2));
  for (const round of perRound ?? []) {
    if (!round.ok) console.log(`round ${round.round}: ${round.problems.join("; ")}`);
  }
  exit(code === 0 ? 0 : 1);
});
