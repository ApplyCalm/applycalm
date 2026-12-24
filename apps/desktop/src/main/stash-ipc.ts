import type { BrowserWindow } from "electron";
import { ApplicationIdSchema } from "../shared/job.ts";
import { DropStashedSchema, PutAsideSchema, STASH_CHANNELS } from "../shared/message-stash.ts";
import { fileWriters } from "./file-writers.ts";
import { handle } from "./ipc.ts";
import type { JobServices } from "./job-ipc.ts";
import { jobStash } from "./job-stash.ts";

export function serveStash(
  window: BrowserWindow,
  { workspace, files, actionFailed }: Pick<JobServices, "workspace" | "files" | "actionFailed">,
): void {
  const { folder } = files;
  const stash = jobStash({ workspace, folder, writers: fileWriters, failed: actionFailed });
  handle(window, STASH_CHANNELS.read, ApplicationIdSchema, stash.read);
  handle(window, STASH_CHANNELS.put, PutAsideSchema, stash.put);
  handle(window, STASH_CHANNELS.drop, DropStashedSchema, stash.drop);
}
