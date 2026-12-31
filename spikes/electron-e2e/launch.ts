import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import type { Browser } from "playwright-core";

const BUNDLE_ID = "com.applycalm.spike.e2e";

export function devToolsEndpoint(child: ChildProcess, stepMs: number): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  let output = "";
  const onData = (chunk: Buffer) => {
    output += chunk.toString();
    // A read can end partway through the browser ID.
    const address = /DevTools listening on (ws:\/\/\S+)\s/.exec(output)?.[1];
    if (address !== undefined) resolve(address);
  };
  const onExit = (code: number | null, signal: NodeJS.Signals | null) =>
    reject(new Error(`The app exited (${code ?? signal}) before DevTools opened: ${output}`));
  const timer = setTimeout(() => reject(new Error(`No DevTools address in ${stepMs} ms`)), stepMs);
  child.once("error", reject);
  child.once("exit", onExit);
  child.stderr?.on("data", onData);
  return promise.finally(() => {
    clearTimeout(timer);
    child.off("error", reject);
    child.off("exit", onExit);
    child.stderr?.off("data", onData);
  });
}

interface Run {
  readonly fronts: readonly string[];
  readonly samplerErrors: readonly string[];
  readonly child?: ChildProcess | undefined;
  readonly browser?: Browser | undefined;
}

function checkFocus({ fronts, samplerErrors }: Run) {
  assert.deepEqual(samplerErrors, []);
  assert.ok(fronts.length > 0, "the focus sampler took no sample");
  assert.ok(!fronts.includes(BUNDLE_ID), "the spike's app came to the front");
}

async function stopApp(child: ChildProcess | undefined) {
  if (child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  const timer = setTimeout(() => child.kill("SIGKILL"), 10_000).unref();
  try {
    child.kill("SIGTERM");
    await exited;
  } finally {
    clearTimeout(timer);
  }
}

export async function finishRun(run: Run) {
  // Closing the browser while the app is still running can leave Playwright waiting for a reply.
  const errors: unknown[] = [];
  const steps: Array<() => Promise<void> | void> = [
    () => checkFocus(run),
    () => stopApp(run.child),
    () => run.browser?.close(),
  ];
  for (const finish of steps) {
    try {
      await finish();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 1) throw new AggregateError(errors, errors.map(String).join("\n"));
  if (errors.length === 1) throw errors[0];
}
