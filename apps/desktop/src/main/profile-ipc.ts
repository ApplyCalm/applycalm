// The IPC handlers of My profile. Each parses what the page sends before it is used (rule 26).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import { RowIdSchema } from "@applycalm/core/profile-inputs";
import { SetupFactsSchema } from "../shared/profile.ts";
import { fileWriters } from "./file-writers.ts";
import { handle, handlePhone } from "./ipc.ts";
import { markDrafts } from "./job-stash.ts";
import { PHONE_PROFILE } from "./phone-calls.ts";
import { atOnce } from "./phone-cvs.ts";
import { phoneProfile } from "./phone-profile.ts";
import { ProfileChangeInputs, profileChanges, readMarked } from "./profile-changes.ts";
import { saveSetupFacts } from "./profile-store.ts";
import type { Workspace } from "./workspace.ts";

export interface ProfileServices {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** Reports what was left behind once an entry itself is gone. */
  readonly failed: (error: unknown) => void;
}

type Calls = ReturnType<typeof profileChanges>;

/** Serves what a phone does with the person's profile. */
function servePhoneProfile(workspace: Workspace, calls: Calls): void {
  const reads = phoneProfile(workspace);
  handlePhone(PHONE_PROFILE.read, Schema.Undefined, reads.read);
  handlePhone(PHONE_PROFILE.row, RowIdSchema, reads.row);
  handlePhone(PHONE_PROFILE.contact, ProfileChangeInputs.contact, calls.contact);
  handlePhone(PHONE_PROFILE.preferences, ProfileChangeInputs.preferences, calls.preferences);
  handlePhone(PHONE_PROFILE.job, ProfileChangeInputs.job, calls.job);
  handlePhone(PHONE_PROFILE.work, ProfileChangeInputs.work, calls.work);
  handlePhone(PHONE_PROFILE.entry, ProfileChangeInputs.entry, calls.entry);
  handlePhone(PHONE_PROFILE.study, ProfileChangeInputs.study, calls.study);
  handlePhone(PHONE_PROFILE.certification, ProfileChangeInputs.certification, calls.certification);
  handlePhone(PHONE_PROFILE.remove, ProfileChangeInputs.remove, calls.remove);
}

/** Serves My profile from the workspace's SQLite file (ARCHITECTURE §6.1). */
export function serveProfile(window: BrowserWindow, services: ProfileServices): void {
  const { workspace, folder, failed } = services;
  // A message put aside may name what the person removed.
  const removed = () => markDrafts({ workspace, folder, writers: fileWriters }).catch(failed);
  const calls = profileChanges(workspace, removed);
  servePhoneProfile(workspace, calls);
  const { contact, preferences, job, entry, work, study, certification, remove } =
    ProfileChangeInputs;
  handle(window, CHANNELS.getProfile, Schema.Undefined, () => workspace(atOnce(readMarked)));
  handle(window, CHANNELS.saveContact, contact, calls.contact);
  handle(window, CHANNELS.savePreferences, preferences, calls.preferences);
  handle(window, CHANNELS.saveSetupFacts, SetupFactsSchema, (input) =>
    workspace(saveSetupFacts(input)),
  );
  handle(window, CHANNELS.saveJob, job, calls.job);
  handle(window, CHANNELS.saveEntry, entry, calls.entry);
  handle(window, CHANNELS.saveJobWork, work, calls.work);
  handle(window, CHANNELS.saveStudy, study, calls.study);
  handle(window, CHANNELS.saveCertification, certification, calls.certification);
  handle(window, CHANNELS.removeFromProfile, remove, calls.remove);
}
