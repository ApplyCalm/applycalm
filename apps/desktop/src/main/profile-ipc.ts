// The IPC handlers of My profile. Each parses what the page sends before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { ContactInputSchema, EntryInputSchema, JobInputSchema } from "../shared/profile.ts";
import { handle } from "./ipc.ts";
import { openProfileStore } from "./profile-store.ts";
import type { Workspace } from "./workspace.ts";

/** Serves My profile from the workspace's SQLite file (ARCHITECTURE §6.1). */
export function serveProfile(window: BrowserWindow, workspace: Workspace): void {
  const store = openProfileStore(workspace);
  handle(window, CHANNELS.getProfile, Schema.Undefined, store.read);
  handle(window, CHANNELS.saveContact, ContactInputSchema, store.saveContact);
  handle(window, CHANNELS.addJob, JobInputSchema, store.addJob);
  handle(window, CHANNELS.saveEntry, EntryInputSchema, store.saveEntry);
}
