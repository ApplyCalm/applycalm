// The IPC handlers of My profile. Each parses what the page sends before it is used (rule 26).
import { Preferences } from "@applycalm/core/preferences";
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  CertificationInputSchema,
  ContactInputSchema,
  EntryInputSchema,
  JobInputSchema,
  JobWorkInputSchema,
  RemoveInputSchema,
  SetupFactsSchema,
  StudyInputSchema,
} from "../shared/profile.ts";
import { handle } from "./ipc.ts";
import { openProfileStore } from "./profile-store.ts";
import type { Workspace } from "./workspace.ts";

/** Serves My profile from the workspace's SQLite file (ARCHITECTURE §6.1). */
export function serveProfile(window: BrowserWindow, workspace: Workspace): void {
  const store = openProfileStore(workspace);
  handle(window, CHANNELS.getProfile, Schema.Undefined, store.read);
  handle(window, CHANNELS.saveContact, ContactInputSchema, store.saveContact);
  handle(window, CHANNELS.savePreferences, Preferences, store.savePreferences);
  handle(window, CHANNELS.saveSetupFacts, SetupFactsSchema, store.saveSetupFacts);
  handle(window, CHANNELS.saveJob, JobInputSchema, store.saveJob);
  handle(window, CHANNELS.saveEntry, EntryInputSchema, store.saveEntry);
  handle(window, CHANNELS.saveJobWork, JobWorkInputSchema, store.saveJobWork);
  handle(window, CHANNELS.saveStudy, StudyInputSchema, store.saveStudy);
  handle(window, CHANNELS.saveCertification, CertificationInputSchema, store.saveCertification);
  handle(window, CHANNELS.removeFromProfile, RemoveInputSchema, store.remove);
}
