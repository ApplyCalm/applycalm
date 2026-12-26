// The app's quit, as T3 Code's DesktopLifecycle holds it: a quit the person asks for, or the
// system's SIGINT or SIGTERM, waits until every stop has ended, so each turn's end is kept and
// Codex has gone before the app exits. A stop that fails still lets the app quit, and rises.
import { app } from "electron";
import { appTraces } from "./traces.ts";

// Longer than a turn takes to stop, by force if need be (PATIENCE_MS in turn-ends.ts), so a second
// Quit as the first starts waits.
const STALL_MS = 13_000;

/** The browser can still hear from a site as turns stop. Save those answers before exit. */
export function quitAfter(
  stops: readonly (() => Promise<void>)[],
  finish: (stopping: Promise<void>) => Promise<void>,
): void {
  let phase: "running" | "waiting" | "allowed" = "running";
  let since = 0;
  const shutDown = () => {
    // First, as a turn can take seconds to stop, and PRIVACY.md says that a quit sends nothing.
    appTraces.quit();
    phase = "waiting";
    since = performance.now();
    void finish(endAll(stops)).finally(() => {
      phase = "allowed";
      app.quit();
    });
  };
  // While a stop hangs, a repeated Quit or signal is the person's way out.
  const again = () => {
    if (performance.now() - since >= STALL_MS) app.exit(0);
  };
  app.on("before-quit", (event) => {
    if (phase === "allowed") return;
    event.preventDefault();
    if (phase === "waiting") again();
    else shutDown();
  });
  const fromSignal = () => {
    if (phase === "waiting") again();
    else if (phase === "running") shutDown();
  };
  process.on("SIGINT", fromSignal);
  process.on("SIGTERM", fromSignal);
}

/** Runs every stop at once, and once all have ended, rejects with the first failure, if any. */
async function endAll(stops: readonly (() => Promise<void>)[]): Promise<void> {
  const stopping = stops.map((stop) => stop());
  await Promise.allSettled(stopping);
  await Promise.all(stopping);
}
