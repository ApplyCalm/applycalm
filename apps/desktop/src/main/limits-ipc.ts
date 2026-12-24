// The IPC handlers of the usage limits: what Settings shows of them, and the application that goes
// on by itself at a reset, which limit-watch.ts starts.
import { type BrowserWindow, powerMonitor } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import { LIMIT_CHANNELS } from "../shared/limits.ts";
import type { HeardLimits } from "./heard-limits.ts";
import { handle } from "./ipc.ts";
import type { JobServices } from "./job-ipc.ts";
import { type LimitWatch, limitWatch } from "./limit-watch.ts";
import { tabNow } from "./phone-retry.ts";

interface LimitServices
  extends HeardLimits, Pick<JobServices, "workspace" | "agentOf" | "changed" | "runs" | "held"> {
  readonly failed: (error: unknown) => void;
}

/** Serves the limits, and gives the watch that waits for them, which the start of the app starts. */
export function serveLimits(window: BrowserWindow, services: LimitServices): LimitWatch {
  const { heard, runs } = services;
  const watch = limitWatch({
    ...services,
    tabNow: (application) => tabNow(services, application),
    goOn: runs.goOnAtReset,
    gone: () => window.isDestroyed(),
    later: (then, ms) => {
      const timer = setTimeout(() => void then(), ms);
      return () => clearTimeout(timer);
    },
  });
  handle(window, LIMIT_CHANNELS.get, Schema.Undefined, heard);
  handle(window, LIMIT_CHANNELS.wait, ApplicationIdSchema, (id) => watch.wait(Number(id)));
  handle(window, LIMIT_CHANNELS.callOff, ApplicationIdSchema, (id) => watch.callOff(Number(id)));
  // A timer stands still while the computer sleeps, and the reset may have come by then.
  powerMonitor.on("resume", () => void watch.look());
  return watch;
}
