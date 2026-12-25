// The IPC handlers that set what was said aside: /clear and "Edit from here" (docs/T3_FEATURES.md
// §3). Each parses what the page sends before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import { QueuedMessageSchema } from "../shared/job-queued.ts";
import { handle } from "./ipc.ts";
import { clearSaid } from "./job-clear.ts";
import type { JobServices, Ordered } from "./job-ipc.ts";
import { rewound } from "./job-rewind.ts";

/** Each in its turn among the application's messages, so none sent before it is missed. */
export function serveAside(window: BrowserWindow, services: JobServices, ordered: Ordered): void {
  handle(window, CHANNELS.clearJobMessages, ApplicationIdSchema, (application) =>
    ordered(application, () => clearSaid(services, application)),
  );
  handle(window, CHANNELS.rewindJobMessage, QueuedMessageSchema, (of) =>
    ordered(of.application, () => rewound(services, of)),
  );
}
