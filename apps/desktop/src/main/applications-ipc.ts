// The IPC handler of the Applications page. It takes no input, and checks that it gets none (rule 26).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { listListedApplications } from "./applications-view.ts";
import { handle } from "./ipc.ts";
import type { Workspace } from "./workspace.ts";

/** Serves the Applications page from the workspace's file (ARCHITECTURE §6). */
export function serveApplications(window: BrowserWindow, workspace: Workspace): void {
  handle(window, CHANNELS.listApplications, Schema.Undefined, () =>
    workspace(listListedApplications),
  );
}
