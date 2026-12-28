// What a phone the person allowed reads of their profile (ARCHITECTURE §8). profile-changes.ts has what
// it changes.
import type { PhoneProfile, PhoneProfileRow } from "@applycalm/core/phone-link/profile";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import {
  contactSeen,
  type Goes,
  preferencesSeen,
  removalSeen,
  rowSeen,
} from "@applycalm/core/profile-seen";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import type { Entry, Profile } from "../shared/profile.ts";
import { type Asker, checkStill } from "./asker.ts";
import { atOnce } from "./phone-cvs.ts";
import { goesNow } from "./profile-changes.ts";
import { profileView } from "./profile-view.ts";
import type { Workspace } from "./workspace.ts";

const listed = ({ id, name, useInCvs }: Entry) => ({
  id,
  name,
  ...(useInCvs ? {} : { keptOut: true as const }),
});

/** The whole profile as the phone lists it, without a line of a job or an entry. */
const readProfile = Effect.gen(function* () {
  const saved = yield* loadProfile;
  const view = profileView(saved, yield* listEntries, []);
  const all: PhoneProfile = {
    ...(view.contact === undefined ? {} : { contact: view.contact }),
    ...(view.preferences === undefined ? {} : { preferences: view.preferences }),
    marks: { contact: contactSeen(saved), preferences: preferencesSeen(saved) },
    jobs: view.jobs.map(({ work, entries, ...job }) => ({
      ...job,
      ...(work === undefined ? {} : { work: true as const }),
      entries: entries.map(listed),
    })),
    others: view.others.map((entry) => ({ ...listed(entry), company: entry.company })),
    studies: view.studies,
    certifications: view.certifications,
  };
  return all;
});

/** `row` with all it says, from the `view` that My profile has of it. */
function rowIn(view: Profile, { row, under, cvs }: Goes): PhoneProfileRow | null {
  const id = String(row.id);
  const marks = {
    mark: rowSeen(row),
    removal: {
      mark: removalSeen({ row, under, cvs }),
      cvs: cvs.map((cv) => ({ id: String(cv.id), name: cv.name })),
    },
  };
  const job = view.jobs.find((one) => one.id === id);
  if (job !== undefined) {
    const { work = { text: "", skills: [] }, entries: _entries, ...rest } = job;
    const entries = under.map((entry) => ({ id: String(entry.id), name: entry.title }));
    return { kind: "job", ...rest, ...work, entries, ...marks };
  }
  const owner = view.jobs.find(({ entries }) => entries.some((entry) => entry.id === id));
  const entry = owner?.entries.find((one) => one.id === id);
  if (owner !== undefined && entry !== undefined) {
    const { company, role } = owner;
    return { kind: "entry", ...entry, company, job: { id: owner.id, role }, ...marks };
  }
  const other = view.others.find((one) => one.id === id);
  if (other !== undefined) return { kind: "entry", ...other, job: null, ...marks };
  const learned = view.studies.find((one) => one.id === id);
  if (learned !== undefined) return { kind: "study", ...learned, ...marks };
  const certified = view.certifications.find((one) => one.id === id);
  return certified === undefined ? null : { kind: "certification", ...certified, ...marks };
}

const readRow = (id: string) =>
  Effect.gen(function* () {
    const goes = yield* goesNow(id);
    if (goes === undefined) return null;
    return rowIn(profileView(undefined, yield* listEntries, []), goes);
  });

/** What a phone reads of the person's profile, as profile-ipc.ts serves it. */
export function phoneProfile(workspace: Workspace) {
  const reads = async <T, E>(asker: Asker, reading: Effect.Effect<T, E, SqlClient.SqlClient>) => {
    const read = await workspace(atOnce(reading));
    checkStill(asker);
    return read;
  };
  return {
    read: (_: undefined, asker: Asker) => reads(asker, readProfile),
    row: (id: string, asker: Asker) => reads(asker, readRow(id)),
  };
}
