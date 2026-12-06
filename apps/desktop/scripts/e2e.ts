// Runs the end-to-end tests on Electron's Node, as the owner chose on 2026-12-01, so they need
// no Node install. Build the test app first: bun apps/desktop/scripts/build.ts --test
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Longest suites first (LPT) so heavy files start at t=0 instead of straggling at the tail.
const SLOW_FIRST: readonly string[] = [
  "measured.e2e.ts",
  "fit-card.e2e.ts",
  "held-line.e2e.ts",
  "applications.e2e.ts",
  "fill.e2e.ts",
  "fill-posted.e2e.ts",
  "cvs.e2e.ts",
  "agent-messages.e2e.ts",
  "questions.e2e.ts",
  "workspace.e2e.ts",
  "shown.e2e.ts",
  "settings.e2e.ts",
  "job-run.e2e.ts",
  "snapshot.e2e.ts",
  "downloads.e2e.ts",
  "profile.e2e.ts",
  "applications-live.e2e.ts",
  "tailor.e2e.ts",
  "browser.e2e.ts",
  "cv-sheet.e2e.ts",
];

// measured.e2e.ts runs 2 appearances x 2 languages concurrently (4 Electron apps).
const MEASURED_APPS = 4;
const STOP_GRACE_MS = 3_000;

/** Selects e2e files matching `requested` (exact filename or stem), or all files when empty. */
export function selectE2eFiles(
  all: readonly string[],
  requested: readonly string[],
): readonly string[] {
  if (requested.length === 0) return all;
  const chosen: string[] = [];
  for (const raw of requested) {
    const target = basename(raw);
    const matches = all.filter((name) => name === target || name === `${target}.e2e.ts`);
    if (matches.length === 0) throw new Error(`No e2e test matches "${raw}".`);
    for (const match of matches) if (!chosen.includes(match)) chosen.push(match);
  }
  return chosen;
}

function slowRank(name: string): number {
  const idx = SLOW_FIRST.indexOf(name);
  return idx === -1 ? SLOW_FIRST.length : idx;
}

function orderSlowFirst(names: readonly string[]): string[] {
  return names.toSorted((a, b) => slowRank(a) - slowRank(b) || a.localeCompare(b));
}

function e2eConcurrency(): number {
  return Math.min(12, Math.max(2, availableParallelism() - 2));
}

function fileWeight(name: string, maxSlots: number): number {
  return name === "measured.e2e.ts" ? Math.min(maxSlots, MEASURED_APPS) : 1;
}

interface FileEntry {
  readonly name: string;
  readonly file: string;
}

interface FileResult {
  readonly name: string;
  readonly code: number;
  readonly signal: NodeJS.Signals | null;
  readonly output: string;
  readonly ms: number;
}

interface ActiveRun {
  readonly child: ChildProcess;
  readonly name: string;
  readonly chunks: Buffer[];
  readonly closed: Promise<void>;
}

function signalGroup(pid: number | undefined, child: ChildProcess, signal: NodeJS.Signals): void {
  if (pid === undefined) return;
  try {
    if (process.platform !== "win32") process.kill(-pid, signal);
    else child.kill(signal);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error;
  }
}

function groupAlive(run: ActiveRun): boolean {
  const pid = run.child.pid;
  if (pid === undefined) return false;
  if (process.platform === "win32")
    return run.child.exitCode === null && run.child.signalCode === null;
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return false;
    throw error;
  }
}

async function waitGroupsGone(runs: readonly ActiveRun[], limitMs: number): Promise<boolean> {
  const deadline = Date.now() + limitMs;
  while (runs.some(groupAlive)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

async function stopActive(active: Set<ActiveRun>): Promise<void> {
  const runs = [...active];
  for (const run of runs) {
    const partial = Buffer.concat(run.chunks).toString("utf8");
    process.stdout.write(`\n[STOPPED] ${run.name}\n${partial}`);
    signalGroup(run.child.pid, run.child, "SIGTERM");
  }
  if (runs.length === 0) return;
  const allClosed = Promise.all(runs.map((run) => run.closed));
  const gone = await waitGroupsGone(runs, STOP_GRACE_MS);
  if (!gone) {
    for (const run of runs) signalGroup(run.child.pid, run.child, "SIGKILL");
    await waitGroupsGone(runs, STOP_GRACE_MS);
  }
  await allClosed;
}

function runFile(electron: string, entry: FileEntry, active: Set<ActiveRun>): Promise<FileResult> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(electron, ["--test", entry.file], {
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    });
    const chunks: Buffer[] = [];
    const { promise: closed, resolve: markClosed } = Promise.withResolvers<void>();
    const tracked: ActiveRun = { child, name: entry.name, chunks, closed };
    active.add(tracked);
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.once("error", (error) => {
      active.delete(tracked);
      markClosed();
      reject(error);
    });
    child.once("close", (code, signal) => {
      active.delete(tracked);
      markClosed();
      resolve({
        name: entry.name,
        code: code ?? 1,
        signal,
        output: Buffer.concat(chunks).toString("utf8"),
        ms: Date.now() - started,
      });
    });
  });
}

function takeNext(
  queue: FileEntry[],
  freeSlots: number,
  maxSlots: number,
): { readonly entry: FileEntry; readonly weight: number } | undefined {
  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i];
    if (entry === undefined) continue;
    const weight = fileWeight(entry.name, maxSlots);
    if (weight <= freeSlots) {
      queue.splice(i, 1);
      return { entry, weight };
    }
  }
  return undefined;
}

function printResult(result: FileResult): void {
  const tag = result.code === 0 ? "PASS" : "FAIL";
  const detail = result.code !== 0 && result.signal !== null ? `, ${result.signal}` : "";
  process.stdout.write(`\n[${tag}] ${result.name} (${(result.ms / 1000).toFixed(1)}s${detail})\n`);
  process.stdout.write(result.output);
}

interface PoolOutcome {
  readonly results: FileResult[];
  readonly interrupted: NodeJS.Signals | undefined;
}

async function runPool(
  electron: string,
  entries: readonly FileEntry[],
  jobs: number,
): Promise<PoolOutcome> {
  const active = new Set<ActiveRun>();
  const queue = [...entries];
  const results: FileResult[] = [];
  const inFlight = new Set<Promise<void>>();
  let used = 0;
  let interrupted: NodeJS.Signals | undefined;
  let failure: unknown;
  const { promise: stopSignal, resolve: onSignal } = Promise.withResolvers<NodeJS.Signals>();
  const handleSignal = (signal: NodeJS.Signals) => {
    interrupted ??= signal;
    onSignal(signal);
  };
  const launch = async (entry: FileEntry, weight: number): Promise<void> => {
    try {
      const result = await runFile(electron, entry, active);
      if (interrupted !== undefined || failure !== undefined) return;
      results.push(result);
      printResult(result);
    } catch (error) {
      failure ??= error;
    } finally {
      used -= weight;
    }
  };
  const startNext = () => {
    for (let picked = takeNext(queue, jobs - used, jobs); picked !== undefined;) {
      used += picked.weight;
      const tracked: Promise<void> = launch(picked.entry, picked.weight).finally(() => {
        inFlight.delete(tracked);
      });
      inFlight.add(tracked);
      picked = takeNext(queue, jobs - used, jobs);
    }
  };
  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);
  try {
    startNext();
    while (inFlight.size > 0) {
      await Promise.race([...inFlight, stopSignal]);
      if (interrupted !== undefined || failure !== undefined) break;
      startNext();
    }
  } finally {
    process.off("SIGINT", handleSignal);
    process.off("SIGTERM", handleSignal);
    if (active.size > 0) await stopActive(active);
  }
  if (failure !== undefined) throw failure;
  return { results, interrupted };
}

async function main(): Promise<void> {
  const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
  const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = join(desktop, "tests", "e2e");
  const all = readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts"))
    .toSorted();
  const selected = orderSlowFirst(selectE2eFiles(all, process.argv.slice(2)));
  if (selected.length === 1 && selected[0] !== undefined) {
    const single = spawnSync(electron, ["--test", join(folder, selected[0])], {
      stdio: "inherit",
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    });
    process.exitCode = single.status ?? 1;
    return;
  }
  const started = Date.now();
  const entries = selected.map((name) => ({ name, file: join(folder, name) }));
  const { results, interrupted } = await runPool(electron, entries, e2eConcurrency());
  if (interrupted !== undefined) {
    process.exitCode = interrupted === "SIGINT" ? 130 : 143;
    return;
  }
  const failed = results.filter((result) => result.code !== 0);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const passed = results.length - failed.length;
  process.stdout.write(
    `\ne2e summary: ${passed}/${results.length} files passed in ${seconds}s` +
      (failed.length === 0 ? "\n" : ` (failed: ${failed.map((r) => r.name).join(", ")})\n`),
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
}

if (import.meta.main) await main();
