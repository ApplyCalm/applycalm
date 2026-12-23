// The IPC handlers of an application's helpers (ARCHITECTURE §3.7). Each parses what the page sends
// before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { HelperAnswerSchema, HelperAskSchema, StopHelperSchema } from "../shared/helper-calls.ts";
import { handle } from "./ipc.ts";
import { askHelper } from "./job-agent.ts";
import type { JobServices } from "./job-ipc.ts";

export function serveHelpers(window: BrowserWindow, services: JobServices): void {
  const { runs, actionFailed } = services;
  /** Reports a failure, and lets the page's own button hear of it. */
  const told = <T>(doing: Promise<T>): Promise<T> =>
    doing.catch((error: unknown) => {
      actionFailed(error);
      throw error;
    });
  handle(window, CHANNELS.stopHelper, StopHelperSchema, ({ application, helper }) =>
    told(runs.stopHelper(Number(application), helper)),
  );
  handle(window, CHANNELS.askHelper, HelperAskSchema, (ask) => told(askHelper(services, ask)));
  handle(window, CHANNELS.answerHelper, HelperAnswerSchema, ({ application, helper, allow }) =>
    told(runs.answerHelper(Number(application), helper, allow)),
  );
}
