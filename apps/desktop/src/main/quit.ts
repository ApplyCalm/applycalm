// The app's quit, as T3 Code's DesktopLifecycle holds it: a quit the person asks for, or the
// system's SIGINT or SIGTERM, waits until every stop has ended, so each turn's end is kept and
// Codex has gone before the app exits. A stop that fails still lets the app quit, and rises.
import { app } from "electron";
import { type QuitAsk, quitAsk } from "./quit-ask.ts";
import { limitQuit } from "./quit-limit.ts";
import { quitSteps } from "./quit-steps.ts";
import { appSites, SAVE_MS } from "./sites-saved.ts";
import { appTraces } from "./traces.ts";

// Longer than a turn takes to stop, by force if need be (PATIENCE_MS in turn-ends.ts), and than the
// save after it, so a second Quit as the first starts waits.
const STALL_MS = 13_000 + SAVE_MS;

let atOnce = false;
/** Quits without the question about work it loses, once the person already said the app ends. */
export function quitAtOnce(): void {
  atOnce = true;
  app.quit();
}

let leave = (): void => app.quit();
/** Quits as `quitAtOnce` does, and calls `last` in place of the exit once every stop has ended. */
export function quitInto(last: () => void): void {
  leave = last;
  quitAtOnce();
}

/**
 * The browser can still hear from a site as turns stop. Save those answers before exit. Gives the
 * question a quit asks first, which `about` names the work for.
 */
export function quitAfter(
  stops: readonly (() => Promise<void>)[],
  finish: (stopping: Promise<void>) => Promise<void>,
): QuitAsk {
  let steps: ReturnType<typeof quitSteps> | undefined;
  let saved = false;
  app.on("session-created", appSites.opened);
  const ask = quitAsk(() => {
    // First, as a turn can take seconds to stop, and PRIVACY.md says that a quit sends nothing.
    appTraces.quit();
    steps = quitSteps({
      finish: () => finish(endAll(stops)),
      save: async () => {
        saved = await appSites.save();
      },
      leave: () => leave(),
      exit: () => app.exit(0),
      stallMs: STALL_MS,
    });
    void steps.run();
  });
  app.on("before-quit", (event) => {
    if (steps?.isGone()) return;
    event.preventDefault();
    // While a stop hangs, a repeated Quit or signal is the person's way out.
    if (steps) steps.again();
    else if (atOnce) ask.signalled();
    else ask.quit();
  });
  const fromSignal = () => {
    if (steps) steps.again();
    else ask.signalled();
  };
  // Electron sets handlers of its own as it starts, which would turn a signal into a plain quit.
  const listen = async () => {
    await app.whenReady();
    process.on("SIGINT", fromSignal);
    process.on("SIGTERM", fromSignal);
  };
  void listen();
  limitQuit(() => saved);
  return ask;
}

/** Runs every stop at once, and once all have ended, rejects with the first failure, if any. */
async function endAll(stops: readonly (() => Promise<void>)[]): Promise<void> {
  const stopping = stops.map((stop) => stop());
  await Promise.allSettled(stopping);
  await Promise.all(stopping);
}
