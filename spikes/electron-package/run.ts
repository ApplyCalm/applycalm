// Starts the packaged app from runs/dist, waits for it to quit, and checks what
// it wrote and what its Info.plist says. Exits with 1 when a check fails.
//   bun run.ts
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { exit } from "node:process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "runs", "dist");
const outDir = join(here, "runs", "launch");
const productName = "ApplyCalm Package Spike";

const archDir = readdirSync(dist).find((name) =>
  existsSync(join(dist, name, `${productName}.app`)),
);
if (archDir === undefined) {
  console.error(`run.ts: no ${productName}.app under runs/dist. Run bun build.ts first.`);
  exit(1);
}
const appPath = join(dist, archDir, `${productName}.app`);
const plistValue = (key: string) =>
  spawnSync(
    "plutil",
    ["-extract", key, "raw", "-o", "-", join(appPath, "Contents", "Info.plist")],
    {
      encoding: "utf8",
    },
  ).stdout.trim();

rmSync(outDir, { recursive: true, force: true });
const started = performance.now();
const child = spawn(join(appPath, "Contents", "MacOS", productName), [], {
  env: { ...process.env, APPLYCALM_SPIKE_OUT: outDir },
  stdio: "inherit",
});
const limit = setTimeout(() => {
  console.error("run.ts: the app took longer than 60 s and was stopped");
  child.kill("SIGKILL");
}, 60_000);

child.on("exit", (code, signal) => {
  clearTimeout(limit);
  const resultFile = join(outDir, "result.json");
  const result: Record<string, unknown> = existsSync(resultFile)
    ? JSON.parse(readFileSync(resultFile, "utf8"))
    : {};
  const report = {
    exit: code ?? signal,
    launchToExitMs: Math.round(performance.now() - started),
    bundleId: plistValue("CFBundleIdentifier"),
    lsUIElement: plistValue("LSUIElement"),
    allowsArbitraryLoads: plistValue("NSAppTransportSecurity.NSAllowsArbitraryLoads"),
    ...result,
  };
  console.log(JSON.stringify(report, null, 2));
  const ok =
    code === 0 &&
    report.bundleId === "com.applycalm.spike.package" &&
    result["isPackaged"] === true;
  exit(ok ? 0 : 1);
});
