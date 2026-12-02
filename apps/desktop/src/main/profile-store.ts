// My profile on the workspace's SQLite file (ARCHITECTURE §6), for the IPC handlers.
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
import { removeEntry } from "@applycalm/core/remove";
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type {
  CertificationInput,
  ContactInput,
  EntryInput,
  JobInput,
  Profile,
  StudyInput,
} from "../shared/profile.ts";
import {
  certificationEntry,
  editedCertification,
  editedEntry,
  editedRole,
  editedStudy,
  entryToSave,
  profileView,
  roleEntry,
  rowOf,
  storedProfile,
  studyEntry,
  workEntry,
} from "./profile-view.ts";
import type { Workspace } from "./workspace.ts";

/** The page named a job or an entry that is not in the profile. */
export class NotInProfile extends Data.TaggedError("NotInProfile")<{ readonly id: string }> {}

export const readProfile = Effect.gen(function* () {
  return profileView(yield* loadProfile, yield* listEntries, yield* listCvs);
});

const thenRead = <E>(change: Effect.Effect<unknown, E, SqlClient.SqlClient>) =>
  Effect.andThen(change, readProfile);

export const saveEntry = (input: EntryInput) =>
  Effect.gen(function* () {
    const found = entryToSave(yield* listEntries, input);
    if ("missing" in found) return yield* new NotInProfile({ id: found.missing });
    // An entry under no job is always one the form changes, so a new one has its job.
    const { job, before } = found;
    if (before !== undefined) yield* updateEntry(before.id, editedEntry(input, before));
    else if (job !== undefined) yield* addEntry(workEntry(input, job));
    return yield* readProfile;
  });

/**
 * Adds a job, or changes one, and answers with its id. A job's entries carry its company, so a
 * new name for the company reaches them in the same transaction (ARCHITECTURE §6.2).
 */
export const saveJob = (input: JobInput) =>
  Effect.gen(function* () {
    if (input.jobId === null) return String(yield* addEntry(roleEntry(input)));
    const rows = yield* listEntries;
    const before = rowOf(rows, "role", input.jobId);
    if (before === undefined) return yield* new NotInProfile({ id: input.jobId });
    const role = editedRole(input, before);
    const renamed = rows.filter((row) => row.roleId === before.id && row.org !== role.org);
    const sql = yield* SqlClient.SqlClient;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* updateEntry(before.id, role);
        for (const { id, ...entry } of renamed) yield* updateEntry(id, { ...entry, org: role.org });
      }),
    );
    return input.jobId;
  });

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

export const saveCertification = (input: CertificationInput) =>
  saveRow("certification", input.certificationId, certificationEntry(input), (before) =>
    editedCertification(input, before),
  );

/** Removes a row, with a job's entries, and takes them out of every CV (ARCHITECTURE §6.2). */
export const removeRow = (id: string) => thenRead(removeEntry(Number(id)));

export interface ProfileStore {
  readonly read: () => Promise<Profile>;
  readonly saveContact: (input: ContactInput) => Promise<Profile>;
  /** Adds or changes the job, and answers with its id, so the page can add its entries. */
  readonly saveJob: (input: JobInput) => Promise<string>;
  readonly saveEntry: (input: EntryInput) => Promise<Profile>;
  readonly saveStudy: (input: StudyInput) => Promise<Profile>;
  readonly saveCertification: (input: CertificationInput) => Promise<Profile>;
  readonly remove: (id: string) => Promise<Profile>;
}

/** My profile on the workspace's file. */
export function openProfileStore(workspace: Workspace): ProfileStore {
  return {
    read: () => workspace(readProfile),
    saveContact: (input) =>
      workspace(
        thenRead(
          Effect.gen(function* () {
            yield* saveProfile(storedProfile(input, yield* loadProfile));
          }),
        ),
      ),
    saveJob: (input) => workspace(saveJob(input)),
    saveEntry: (input) => workspace(saveEntry(input)),
    saveStudy: (input) => workspace(saveStudy(input)),
    saveCertification: (input) => workspace(saveCertification(input)),
    remove: (id) => workspace(removeRow(id)),
  };
}
