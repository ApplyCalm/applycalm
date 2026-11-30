// Electron's main process. Opens no window. Runs one test file in this process
// with node:test's run(), writes runs/electron/<file>.json and quits with 0
// when every test passed.
//   electron main.ts <test file>
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { run } from "node:test";
import { fileURLToPath } from "node:url";
import { app } from "electron";

const here = dirname(fileURLToPath(import.meta.url));
const testFile = join(here, process.argv.at(-1) ?? "");
const runDir = join(here, "runs", "electron");
mkdirSync(runDir, { recursive: true });
// Electron writes its profile under ~/Library by default. Keep it in this folder.
app.setPath("userData", join(runDir, "userdata"));
// Set before ready, so the app never becomes the active app on macOS.
if (process.platform === "darwin") app.setActivationPolicy("accessory");

type Failure = { name: string; error: string };

// In this process run() reports each test but never ends its stream, and
// forceExit does not end it either. So the spike stops by itself once every
// top-level test it saw queued has passed or failed.
async function runTests() {
  const queued = new Set<string>();
  const passed: string[] = [];
  const failed: Failure[] = [];
  const stream = run({ files: [testFile], isolation: "none" });
  for await (const event of stream) {
    if (event.type === "test:enqueue" && event.data.nesting === 0) queued.add(event.data.name);
    if (event.type === "test:pass" && event.data.nesting === 0) passed.push(event.data.name);
    if (event.type === "test:fail" && event.data.nesting === 0) {
      failed.push({ name: event.data.name, error: String(event.data.details.error) });
    }
    if (queued.size > 0 && passed.length + failed.length === queued.size) break;
  }
  return { queued: [...queued], passed, failed };
}

function finish(report: Record<string, unknown>, code: number) {
  const name = `${basename(testFile, ".ts")}.json`;
  writeFileSync(join(runDir, name), `${JSON.stringify(report, null, 2)}\n`);
  app.exit(code);
}

async function main() {
  await app.whenReady();
  const { queued, passed, failed } = await runTests();
  const report = { electron: process.versions.electron, queued, passed, failed };
  finish(report, failed.length === 0 && passed.length > 0 ? 0 : 1);
}

// Not awaited at the top level: in this spike, a top-level await of
// whenReady() in the entry module never returned.
main().catch((error: unknown) => finish({ error: String(error) }, 1));
