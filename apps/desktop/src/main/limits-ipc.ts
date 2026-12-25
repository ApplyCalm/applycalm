// The IPC handlers of the usage limits: what Settings shows of them, and the application that goes
// on by itself at a reset, which limit-watch.ts starts.
import { type BrowserWindow, powerMonitor } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import {
  GoOnWithSchema,
  LIMIT_CHANNELS,
  LimitAskSchema,
  StandInAskSchema,
} from "../shared/limits.ts";
import type { HeardLimits } from "./heard-limits.ts";
import { handle } from "./ipc.ts";
import type { JobServices } from "./job-ipc.ts";
import { type SignInAccounts, type SignInChanged, signInChanged } from "./limit-sign-ins.ts";
import { type LimitWatch, limitWatch } from "./limit-watch.ts";
import { tabNow } from "./phone-retry.ts";
import { fallbackShares, goOnWith, standInOf } from "./stand-in.ts";

type AsksOf = "workspace" | "agentOf" | "signedInSince" | "changed" | "runs" | "held";

interface LimitServices
  extends HeardLimits, Omit<SignInAccounts, "runs">, Pick<JobServices, AsksOf> {
  readonly failed: (error: unknown) => void;
}

/** The watch that waits for the limits, and what a sign-in tells of. */
export interface ServedLimits extends Omit<LimitWatch, "signInChanged"> {
  readonly signInChanged: SignInChanged;
}

/** Serves the limits, and gives the watch that waits for them, which the start of the app starts. */
export function serveLimits(window: BrowserWindow, services: LimitServices): ServedLimits {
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
  handle(window, LIMIT_CHANNELS.wait, LimitAskSchema, ({ application, run }) =>
    watch.wait(Number(application), run),
  );
  handle(window, LIMIT_CHANNELS.callOff, ApplicationIdSchema, (id) => watch.callOff(Number(id)));
  handle(window, LIMIT_CHANNELS.standIn, StandInAskSchema, (search) => standInOf(services, search));
  handle(window, LIMIT_CHANNELS.goOnWith, GoOnWithSchema, async (ask) => {
    const kept = await goOnWith(services, ask);
    // Refused, the page reads the application again too, for the agent Settings names by now.
    services.changed(Number(ask.application));
    return kept;
  });
  handle(window, LIMIT_CHANNELS.fallbackShares, Schema.Undefined, () => fallbackShares(services));
  // A timer stands still while the computer sleeps, and the reset may have come by then.
  powerMonitor.on("resume", () => void watch.look());
  const signedIn = signInChanged(services, watch);
  return {
    ...watch,
    signInChanged: async (...of) => {
      await signedIn(...of);
      if (!window.isDestroyed()) window.webContents.send(LIMIT_CHANNELS.changed);
    },
  };
}
