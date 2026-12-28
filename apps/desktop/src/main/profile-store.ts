// My profile on the workspace's SQLite file (ARCHITECTURE §6), for the IPC handlers.
import { saveFilledProfile } from "@applycalm/core/cv-originals";
import { listCvs } from "@applycalm/core/cvs";
import {
  addEntry,
  type Entry,
  listEntries,
  loadProfile,
  saveProfile,
  type StoredEntry,
  updateEntry,
} from "@applycalm/core/profile";
import { type Preferences, withPreferences } from "@applycalm/core/preferences";
import { changeEntry } from "@applycalm/core/keep-out";
import { removeEntry } from "@applycalm/core/remove";
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type {
  CertificationInput,
  ContactInput,
  EntryInput,
  JobInput,
  JobWorkInput,
  StudyInput,
} from "@applycalm/core/profile-inputs";
import type { Profile, SetupFacts } from "../shared/profile.ts";
import {
  certificationEntry,
  editedCertification,
  editedEntry,
  editedRole,
  editedStudy,
  editedWork,
  entryToSave,
  profileView,
  roleEntry,
  rowOf,
  storedProfile,
  storedSetupFacts,
  studyEntry,
  workEntry,
} from "./profile-view.ts";
import type { Workspace } from "./workspace.ts";

/** The page named a job or an entry that is not in the profile. */
export class NotInProfile extends Data.TaggedError("NotInProfile")<{ readonly id: string }> {}

/** The set-up's Preferences came without a name, and no profile holds one. */
export class NoProfileName extends Data.TaggedError("NoProfileName") {}

export const readProfile = Effect.gen(function* () {
  return profileView(yield* loadProfile, yield* listEntries, yield* listCvs);
});

/**
 * Reads the rows a change starts from and writes it as one transaction, which holds the file's
 * one connection, so another save cannot land between the read and the write.
 */
const atomically = <A, E>(change: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(change);
  });

/**
 * Makes a change and reads My profile after it in one transaction, so a read that fails takes the
 * change back, and the person's next try saves it once.
 */
const thenRead = <E>(change: Effect.Effect<unknown, E, SqlClient.SqlClient>) =>
  atomically(Effect.andThen(change, readProfile));

export const saveSetupFacts = (input: SetupFacts) =>
  thenRead(
    Effect.gen(function* () {
      const profile = storedSetupFacts(input, yield* loadProfile);
      if (profile === undefined) return yield* new NoProfileName();
      return yield* saveFilledProfile(profile);
    }),
  );

/** Saves the contact facts form, and keeps the preferences saved before. */
export const saveContact = (input: ContactInput) =>
  thenRead(
    Effect.gen(function* () {
      yield* saveProfile(storedProfile(input, yield* loadProfile));
    }),
  );

export const saveEntry = (input: EntryInput) =>
  thenRead(
    Effect.gen(function* () {
      const found = entryToSave(yield* listEntries, input);
      if ("missing" in found) return yield* new NotInProfile({ id: found.missing });
      // An entry under no job is always one the form changes, so a new one has its job.
      const { job, before } = found;
      // One the form keeps out of CVs leaves the CVs the person was told of, or nothing is saved.
      const losing = (input.losing ?? []).map(Number);
      if (before !== undefined)
        return yield* changeEntry(before.id, editedEntry(input, before), losing);
      if (job !== undefined) return yield* addEntry(workEntry(input, job));
      return undefined;
    }),
  );

/**
 * Adds a job, or changes one, and answers with its id. A job's entries carry its company, so a
 * new name for the company reaches them in the same transaction (ARCHITECTURE §6.2).
 */
export const saveJob = (input: JobInput) =>
  atomically(
    Effect.gen(function* () {
      if (input.jobId === null) return String(yield* addEntry(roleEntry(input)));
      const rows = yield* listEntries;
      const before = rowOf(rows, "role", input.jobId);
      if (before === undefined) return yield* new NotInProfile({ id: input.jobId });
      const role = editedRole(input, before);
      yield* updateEntry(before.id, role);
      for (const { id, ...entry } of rows)
        if (entry.roleId === before.id && entry.org !== role.org)
          yield* updateEntry(id, { ...entry, org: role.org });
      return input.jobId;
    }),
  );

/** Changes the lines and skills kept on a job itself. */
export const saveJobWork = (input: JobWorkInput) =>
  thenRead(
    Effect.gen(function* () {
      const before = rowOf(yield* listEntries, "role", input.jobId);
      if (before === undefined) return yield* new NotInProfile({ id: input.jobId });
      return yield* updateEntry(before.id, editedWork(input, before));
    }),
  );

/** Adds the row a form made, or changes the row of this kind with the form's id. */
const saveRow = (
  type: Entry["type"],
  id: string | null,
  made: Entry,
  edited: (before: StoredEntry) => Entry,
) =>
  thenRead(
    Effect.gen(function* () {
      if (id === null) return yield* addEntry(made);
      const before = rowOf(yield* listEntries, type, id);
      if (before === undefined) return yield* new NotInProfile({ id });
      return yield* updateEntry(before.id, edited(before));
    }),
  );

export const saveStudy = (input: StudyInput) =>
  saveRow("education", input.studyId, studyEntry(input), (before) => editedStudy(input, before));

/** Keeps what the person looks for on their profile, which their contact facts start. */
export const savePreferences = (given: Preferences) =>
  thenRead(
    Effect.gen(function* () {
      const profile = yield* loadProfile;
      if (profile === undefined) return yield* new NotInProfile({ id: "contact" });
      const preferences = withPreferences(profile.preferences, given);
      return yield* saveProfile({ ...profile, preferences });
    }),
  );

export const saveCertification = (input: CertificationInput) =>
  saveRow("certification", input.certificationId, certificationEntry(input), (before) =>
    editedCertification(input, before),
  );

/** Removes a row, with a job's entries, and takes them out of every CV (ARCHITECTURE §6.2). */
export const removeRow = (id: string) => thenRead(removeEntry(Number(id)));

export interface ProfileStore {
  readonly read: () => Promise<Profile>;
  readonly saveContact: (input: ContactInput) => Promise<Profile>;
  readonly savePreferences: (input: Preferences) => Promise<Profile>;
  readonly saveSetupFacts: (input: SetupFacts) => Promise<Profile>;
  /** Adds or changes the job, and answers with its id, so the page can add its entries. */
  readonly saveJob: (input: JobInput) => Promise<string>;
  readonly saveEntry: (input: EntryInput) => Promise<Profile>;
  readonly saveJobWork: (input: JobWorkInput) => Promise<Profile>;
  readonly saveStudy: (input: StudyInput) => Promise<Profile>;
  readonly saveCertification: (input: CertificationInput) => Promise<Profile>;
  readonly remove: (id: string) => Promise<Profile>;
}

/** My profile on the workspace's file. */
export function openProfileStore(workspace: Workspace): ProfileStore {
  return {
    read: () => workspace(readProfile),
    saveContact: (input) => workspace(saveContact(input)),
    savePreferences: (input) => workspace(savePreferences(input)),
    saveSetupFacts: (input) => workspace(saveSetupFacts(input)),
    saveJob: (input) => workspace(saveJob(input)),
    saveEntry: (input) => workspace(saveEntry(input)),
    saveJobWork: (input) => workspace(saveJobWork(input)),
    saveStudy: (input) => workspace(saveStudy(input)),
    saveCertification: (input) => workspace(saveCertification(input)),
    remove: (id) => workspace(removeRow(id)),
  };
}
