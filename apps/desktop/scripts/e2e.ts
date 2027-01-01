// Runs the end-to-end tests on Electron's Node, as the owner chose on 2026-12-01, so they need
// no Node install. Build the test app first: bun apps/desktop/scripts/build.ts --test
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, constants } from "node:os";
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

// Matches tests/e2e/measured.e2e.ts: 4 apps on 6+ cores (2 appearances x 2 languages), else 2.
const MEASURED_CONCURRENT_CORES = 6;
const STOP_GRACE_MS = 3_000;
// Each test has its own limit, but a file can hang after or between them. The slowest takes minutes.
const FILE_LIMIT_MS = 15 * 60_000;
const STOP_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];

const VISUAL_SUITE = "measured.e2e.ts";

/** Selects e2e files matching `requested` (exact filename or stem), or functional suites when empty. */
export function selectE2eFiles(
  all: readonly string[],
  requested: readonly string[],
): readonly string[] {
  if (requested.length === 0) return all.filter((name) => name !== VISUAL_SUITE);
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
  const raw = Number(process.env["APPLYCALM_E2E_JOBS"]);
  if (Number.isInteger(raw) && raw >= 1 && raw <= 8) return raw;
  // With twelve slots, an app stalled on exit even without shader writes. Four slots let the
  // measured pass run both languages and themes together without competing with other suites.
  return Math.min(4, Math.max(2, availableParallelism() - 2));
}

function fileWeight(name: string, maxSlots: number): number {
  if (name !== "measured.e2e.ts") return 1;
  const apps = availableParallelism() >= MEASURED_CONCURRENT_CORES ? 4 : 2;
  return Math.min(maxSlots, apps);
}

function exitCodeForSignal(signal: NodeJS.Signals): number {
  const code = constants.signals[signal];
  return typeof code === "number" ? 128 + code : 1;
}

interface FileEntry {
  readonly name: string;
  readonly file: string;
  /** How long the file may run before it is stopped and fails. */
  readonly limitMs: number;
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
  /** Ends the run before its time is over. */
  readonly stop: () => void;
  /** Settles once `runFile` is done with it. */
  readonly over: Promise<void>;
}

function errorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (errorCode(error) === "ESRCH") return false;
    // EPERM: the process is there, run by another user.
    if (errorCode(error) === "EPERM") return true;
    throw error;
  }
}

/** Removes `folder`, and whether it went. Windows keeps one while any program has a file of it open. */
function removed(folder: string): boolean {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    return true;
  } catch (error) {
    const held = ["EBUSY", "EPERM", "ENOTEMPTY"].includes(errorCode(error) ?? "");
    if (process.platform === "win32" && held) return false;
    throw error;
  }
}

/**
 * Removes the folders of earlier runs whose process has ended. A failed run keeps its folder
 * (`tests/e2e/app.ts`) until the next run, so they do not pile up. One that a program on Windows
 * still holds stays for the run after. Answers the names removed.
 */
export function clearOldRuns(root: string): readonly string[] {
  if (!existsSync(root)) return [];
  const ended = readdirSync(root).filter((name) => {
    const pid = Number(/^run-(\d+)$/.exec(name)?.[1]);
    // A process number is from 1 to the largest signed 32-bit number. Any other names no run.
    return Number.isInteger(pid) && pid >= 1 && pid <= 2 ** 31 - 1 && !processAlive(pid);
  });
  // A run that ends as this one starts may hold a file a moment longer, as tests/e2e/app.ts allows.
  return ended.filter((name) => removed(join(root, name)));
}

function signalGroup(pid: number | undefined, child: ChildProcess, signal: NodeJS.Signals): void {
  if (pid === undefined) return;
  try {
    if (process.platform !== "win32") process.kill(-pid, signal);
    else child.kill(signal);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ESRCH") return;
    if (code === "EPERM") {
      child.kill(signal);
      return;
    }
    throw error;
  }
}

function groupAlive(run: ActiveRun): boolean {
  const pid = run.child.pid;
  if (pid === undefined) return false;
  if (process.platform === "win32")
    return run.child.exitCode === null && run.child.signalCode === null;
  // Unix takes a group's number below zero.
  return processAlive(-pid);
}

async function waitGroupGone(run: ActiveRun, limitMs: number): Promise<boolean> {
  const deadline = Date.now() + limitMs;
  while (groupAlive(run)) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
}

/** Stops every program of `run` that is left, and answers whether all of them went. */
async function sweepGroup(run: ActiveRun): Promise<boolean> {
  if (!groupAlive(run)) return true;
  signalGroup(run.child.pid, run.child, "SIGTERM");
  if (await waitGroupGone(run, STOP_GRACE_MS)) return true;
  signalGroup(run.child.pid, run.child, "SIGKILL");
  return waitGroupGone(run, STOP_GRACE_MS);
}

const textOf = (chunks: readonly Buffer[]) => Buffer.concat(chunks).toString("utf8");

/** Stops `active` and says what each had come to: at once, as the runner may be killed next. */
async function stopActive(active: ReadonlySet<ActiveRun>, printPartial: boolean): Promise<void> {
  const stopOne = async (run: ActiveRun): Promise<void> => {
    const printed = run.chunks.length;
    if (printPartial) process.stdout.write(`\n[STOPPED] ${run.name}\n${textOf(run.chunks)}`);
    run.stop();
    await run.over;
    if (printPartial) process.stdout.write(textOf(run.chunks.slice(printed)));
  };
  await Promise.all([...active].map(stopOne));
}

/** Whether `done` came within `limitMs`. It throws what `done` throws. */
async function cameIn(done: Promise<unknown>, limitMs: number): Promise<boolean> {
  const { promise: over, resolve } = Promise.withResolvers<false>();
  const timer = setTimeout(resolve, limitMs, false);
  try {
    return await Promise.race([done.then(() => true), over]);
  } finally {
    clearTimeout(timer);
  }
}

interface FileEnd {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  /** Its time was over before it ended. */
  readonly late: boolean;
  /** A program it started is still there. */
  readonly left: boolean;
}

/** What a file's run counts as: 0 only when it ended well, in time, and left nothing behind. */
export function codeOf({ code, signal, late, left }: FileEnd): number {
  const own = code ?? (signal !== null ? exitCodeForSignal(signal) : 1);
  return own === 0 && (late || left) ? 1 : own;
}

/**
 * Stops what `run` left behind, and answers whether something is there still. A program that made a
 * group of its own is out of reach, and shows by the output it holds: that is let go.
 */
async function leavesAny(run: ActiveRun, closed: Promise<unknown>): Promise<boolean> {
  const swept = await sweepGroup(run);
  if (swept && (await cameIn(closed, STOP_GRACE_MS))) return false;
  for (const output of [run.child.stdout, run.child.stderr]) output?.destroy();
  run.child.unref();
  return true;
}

export async function runFile(
  electron: string,
  { name, file, limitMs }: FileEntry,
  active: Set<ActiveRun>,
  inherit: boolean,
): Promise<FileResult> {
  const started = Date.now();
  const child = spawn(electron, ["--test", file], {
    detached: process.platform !== "win32",
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  const chunks: Buffer[] = [];
  const say = (note: string) => {
    if (inherit) process.stdout.write(note);
    else chunks.push(Buffer.from(note));
  };
  child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
  child.stderr?.on("data", (chunk: Buffer) => chunks.push(chunk));
  const closed = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", () => resolve());
  });
  const { promise: stopped, resolve: stop } = Promise.withResolvers<void>();
  const { promise: over, resolve: markOver } = Promise.withResolvers<void>();
  const run: ActiveRun = { child, name, chunks, stop, over };
  active.add(run);
  try {
    const late = !(await cameIn(Promise.race([closed, stopped]), limitMs));
    if (late) say(`\n${name} was still running after ${limitMs / 1000} s, and was stopped.\n`);
    // Also sweeps any grandchild Electron process left behind if the worker exited abruptly.
    const left = await leavesAny(run, closed);
    if (left) say(`\n${name} left a program that could not be stopped.\n`);
    const { exitCode, signalCode: signal } = child;
    return {
      name,
      code: codeOf({ code: exitCode, signal, late, left }),
      signal,
      output: textOf(chunks),
      ms: Date.now() - started,
    };
  } finally {
    active.delete(run);
    markOver();
  }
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
  inherit: boolean,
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
    if (interrupted !== undefined) return;
    interrupted = signal;
    onSignal(signal);
  };
  const launch = async (entry: FileEntry, weight: number): Promise<void> => {
    try {
      const result = await runFile(electron, entry, active, inherit);
      if (interrupted !== undefined || failure !== undefined) return;
      results.push(result);
      if (!inherit) printResult(result);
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
  for (const sig of STOP_SIGNALS) process.on(sig, handleSignal);
  try {
    startNext();
    while (inFlight.size > 0) {
      await Promise.race([...inFlight, stopSignal]);
      if (interrupted !== undefined || failure !== undefined) break;
      startNext();
    }
  } finally {
    if (active.size > 0) await stopActive(active, !inherit);
    for (const sig of STOP_SIGNALS) process.off(sig, handleSignal);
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
  clearOldRuns(join(desktop, "dist", "e2e"));
  const inherit = selected.length === 1;
  const started = Date.now();
  const entries = selected.map((name) => ({
    name,
    file: join(folder, name),
    limitMs: FILE_LIMIT_MS,
  }));
  const { results, interrupted } = await runPool(electron, entries, e2eConcurrency(), inherit);
  if (interrupted !== undefined) {
    process.exitCode = exitCodeForSignal(interrupted);
    return;
  }
  if (inherit) {
    process.exitCode = results[0]?.code ?? 1;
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
