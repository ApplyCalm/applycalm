// My profile on the workspace's SQLite file (ARCHITECTURE §6), for the IPC handlers.
import { mkdirSync } from "node:fs";
import {
  addEntry,
  listEntries,
  loadProfile,
  saveProfile,
  updateEntry,
} from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Data, Effect, ManagedRuntime } from "effect";
import type { ContactInput, EntryInput, JobInput, Profile } from "../shared/profile.ts";
import {
  editedEntry,
  entryToSave,
  profileView,
  roleEntry,
  storedProfile,
  workEntry,
} from "./profile-view.ts";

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

/** Opens the file in `folder`, making the folder when it is new. */
export function openProfileStore(folder: string): ProfileStore {
  mkdirSync(folder, { recursive: true });
  const runtime = ManagedRuntime.make(storageLayer(folder));
  return {
    read: () => runtime.runPromise(read),
    saveContact: (input) =>
      runtime.runPromise(
        Effect.gen(function* () {
          yield* saveProfile(storedProfile(input, yield* loadProfile));
          return yield* read;
        }),
      ),
    addJob: (input) => runtime.runPromise(addEntry(roleEntry(input)).pipe(Effect.map(String))),
    saveEntry: (input) => runtime.runPromise(saveEntry(input)),
  };
}
