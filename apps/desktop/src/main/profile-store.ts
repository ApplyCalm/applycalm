// My profile on the workspace's SQLite file (ARCHITECTURE §6), for the IPC handlers.
import {
  addEntry,
  listEntries,
  loadProfile,
  saveProfile,
  updateEntry,
} from "@applycalm/core/profile";
import { Data, Effect } from "effect";
import type { ContactInput, EntryInput, JobInput, Profile } from "../shared/profile.ts";
import {
  editedEntry,
  entryToSave,
  profileView,
  roleEntry,
  storedProfile,
  workEntry,
} from "./profile-view.ts";
import type { Workspace } from "./workspace.ts";

/** The page named a job or an entry that is not in the profile. */
export class NotInProfile extends Data.TaggedError("NotInProfile")<{ readonly id: string }> {}

const read = Effect.gen(function* () {
  return profileView(yield* loadProfile, yield* listEntries);
});

const saveEntry = (input: EntryInput) =>
  Effect.gen(function* () {
    const found = entryToSave(yield* listEntries, input);
    if ("missing" in found) return yield* new NotInProfile({ id: found.missing });
    if (found.before === undefined) yield* addEntry(workEntry(input, found.job));
    else yield* updateEntry(found.before.id, editedEntry(input, found.before));
    return yield* read;
  });

export interface ProfileStore {
  readonly read: () => Promise<Profile>;
  readonly saveContact: (input: ContactInput) => Promise<Profile>;
  /** Adds the job, and answers with its id, so the page can add its entries. */
  readonly addJob: (input: JobInput) => Promise<string>;
  readonly saveEntry: (input: EntryInput) => Promise<Profile>;
}

/** My profile on the workspace's file. */
export function openProfileStore(workspace: Workspace): ProfileStore {
  return {
    read: () => workspace(read),
    saveContact: (input) =>
      workspace(
        Effect.gen(function* () {
          yield* saveProfile(storedProfile(input, yield* loadProfile));
          return yield* read;
        }),
      ),
    addJob: (input) => workspace(addEntry(roleEntry(input)).pipe(Effect.map(String))),
    saveEntry: (input) => workspace(saveEntry(input)),
  };
}
