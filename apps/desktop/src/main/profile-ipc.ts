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
  RowIdSchema,
  StudyInputSchema,
} from "@applycalm/core/profile-inputs";
import { SetupFactsSchema } from "../shared/profile.ts";
import { fileWriters } from "./file-writers.ts";
import { handle, handlePhone } from "./ipc.ts";
import { markDrafts } from "./job-stash.ts";
import { PHONE_PROFILE } from "./phone-calls.ts";
import { phoneProfile, PhoneProfileInputs } from "./phone-profile.ts";
import { openProfileStore } from "./profile-store.ts";
import type { Workspace } from "./workspace.ts";

export interface ProfileServices {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  /** Reports what was left behind once an entry itself is gone. */
  readonly failed: (error: unknown) => void;
}

/** Serves what a phone does with the person's profile. */
function servePhoneProfile(workspace: Workspace, removed: () => Promise<void>): void {
  const calls = phoneProfile(workspace, removed);
  handlePhone(PHONE_PROFILE.read, Schema.Undefined, calls.read);
  handlePhone(PHONE_PROFILE.row, PhoneProfileInputs.row, calls.row);
  handlePhone(PHONE_PROFILE.contact, PhoneProfileInputs.contact, calls.contact);
  handlePhone(PHONE_PROFILE.preferences, PhoneProfileInputs.preferences, calls.preferences);
  handlePhone(PHONE_PROFILE.job, PhoneProfileInputs.job, calls.job);
  handlePhone(PHONE_PROFILE.work, PhoneProfileInputs.work, calls.work);
  handlePhone(PHONE_PROFILE.entry, PhoneProfileInputs.entry, calls.entry);
  handlePhone(PHONE_PROFILE.study, PhoneProfileInputs.study, calls.study);
  handlePhone(PHONE_PROFILE.certification, PhoneProfileInputs.certification, calls.certification);
  handlePhone(PHONE_PROFILE.remove, PhoneProfileInputs.remove, calls.remove);
}

/** Serves My profile from the workspace's SQLite file (ARCHITECTURE §6.1). */
export function serveProfile(window: BrowserWindow, services: ProfileServices): void {
  const { workspace, folder, failed } = services;
  const store = openProfileStore(workspace);
  // A message put aside may name what the person removed.
  const removed = () => markDrafts({ workspace, folder, writers: fileWriters }).catch(failed);
  servePhoneProfile(workspace, removed);
  handle(window, CHANNELS.getProfile, Schema.Undefined, store.read);
  handle(window, CHANNELS.saveContact, ContactInputSchema, store.saveContact);
  handle(window, CHANNELS.savePreferences, Preferences, store.savePreferences);
  handle(window, CHANNELS.saveSetupFacts, SetupFactsSchema, store.saveSetupFacts);
  handle(window, CHANNELS.saveJob, JobInputSchema, store.saveJob);
  handle(window, CHANNELS.saveEntry, EntryInputSchema, store.saveEntry);
  handle(window, CHANNELS.saveJobWork, JobWorkInputSchema, store.saveJobWork);
  handle(window, CHANNELS.saveStudy, StudyInputSchema, store.saveStudy);
  handle(window, CHANNELS.saveCertification, CertificationInputSchema, store.saveCertification);
  handle(window, CHANNELS.removeFromProfile, RowIdSchema, async (id) => {
    const profile = await store.remove(id);
    await removed();
    return profile;
  });
}
