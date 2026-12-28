// What a phone the person allowed does with their profile (ARCHITECTURE §8). A change names the mark
// of what the phone showed, which is compared in the transaction that saves it.
import { listCvs } from "@applycalm/core/cvs";
import type {
  PhoneProfile,
  PhoneProfileRow,
  ProfileChange,
} from "@applycalm/core/phone-link/profile";
import { Preferences } from "@applycalm/core/preferences";
import { listEntries, loadProfile, type StoredEntry } from "@applycalm/core/profile";
import {
  CertificationInputSchema,
  ContactInputSchema,
  EditedEntrySchema,
  EditedJobSchema,
  JobWorkInputSchema,
  NewEntrySchema,
  NewJobSchema,
  RowIdSchema,
  StudyInputSchema,
} from "@applycalm/core/profile-inputs";
import {
  contactSeen,
  type Goes,
  goesWith,
  preferencesSeen,
  removalSeen,
  rowSeen,
} from "@applycalm/core/profile-seen";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { CvMarkSchema } from "../shared/cvs.ts";
import type { Profile } from "../shared/profile.ts";
import { type Asker, checkStill } from "./asker.ts";
import { atOnce } from "./phone-cvs.ts";
import {
  removeRow,
  saveCertification,
  saveContact,
  saveEntry,
  saveJob,
  saveJobWork,
  savePreferences,
  saveStudy,
} from "./profile-store.ts";
import { profileView } from "./profile-view.ts";
import type { Workspace } from "./workspace.ts";

const mark = CvMarkSchema;
const { studyId: _study, ...study } = StudyInputSchema.fields;
const { certificationId: _certification, ...certification } = CertificationInputSchema.fields;

/** What each call takes, with the limits of the desktop's own forms. What changes a row that is there
 * has to name its mark, and a new row has none. */
export const PhoneProfileInputs = {
  row: RowIdSchema,
  contact: Schema.Struct({ ...ContactInputSchema.fields, mark }),
  preferences: Schema.Struct({ ...Preferences.fields, mark }),
  job: Schema.Union([NewJobSchema, Schema.Struct({ ...EditedJobSchema.fields, mark })]),
  work: Schema.Struct({ ...JobWorkInputSchema.fields, mark }),
  entry: Schema.Union([NewEntrySchema, Schema.Struct({ ...EditedEntrySchema.fields, mark })]),
  study: Schema.Union([
    Schema.Struct({ studyId: Schema.Null, ...study }),
    Schema.Struct({ studyId: RowIdSchema, ...study, mark }),
  ]),
  certification: Schema.Union([
    Schema.Struct({ certificationId: Schema.Null, ...certification }),
    Schema.Struct({ certificationId: RowIdSchema, ...certification, mark }),
  ]),
  remove: Schema.Struct({ id: RowIdSchema, mark }),
};
type Input<Call extends keyof typeof PhoneProfileInputs> =
  (typeof PhoneProfileInputs)[Call]["Type"];

const named = ({ id, name }: { readonly id: string; readonly name: string }) => ({ id, name });

/** The whole profile as the phone lists it, without a line of a job or an entry. */
const readProfile = Effect.gen(function* () {
  const saved = yield* loadProfile;
  const view = profileView(saved, yield* listEntries, []);
  const listed: PhoneProfile = {
    ...(view.contact === undefined ? {} : { contact: view.contact }),
    ...(view.preferences === undefined ? {} : { preferences: view.preferences }),
    marks: { contact: contactSeen(saved), preferences: preferencesSeen(saved) },
    jobs: view.jobs.map(({ work, entries, ...job }) => ({
      ...job,
      ...(work === undefined ? {} : { work: true as const }),
      entries: entries.map(named),
    })),
    others: view.others.map(({ id, name, company }) => ({ id, name, company })),
    studies: view.studies,
    certifications: view.certifications,
  };
  return listed;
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

const withId = (rows: readonly StoredEntry[], id: string) =>
  rows.find((row) => String(row.id) === id);

/** What a removal of row `id` takes with it now, or undefined when there is no such row. */
const goesNow = (id: string) =>
  Effect.gen(function* () {
    const rows = yield* listEntries;
    const row = withId(rows, id);
    return row && goesWith(row, rows, yield* listCvs);
  });

const readRow = (id: string) =>
  Effect.gen(function* () {
    const goes = yield* goesNow(id);
    if (goes === undefined) return null;
    return rowIn(profileView(undefined, yield* listEntries, []), goes);
  });

type Fault = Effect.Error<ReturnType<typeof saveEntry>>;
type Change = Effect.Effect<unknown, Fault, SqlClient.SqlClient>;
interface Marked {
  /** The mark of it now, or undefined when it is not there. */
  readonly now: Effect.Effect<string | undefined, Fault, SqlClient.SqlClient>;
  /** The mark of what the phone showed. */
  readonly shown: string;
}

const since = () => Effect.succeed("changedSince" as const);
const gone = () => Effect.succeed("gone" as const);

/** Runs `change` when what it is about is still as the phone showed it, or is new. An entry that another
 * CV shows by now is a change too, as the person was not told of that CV. */
const changed = (asker: Asker, marked: Marked | undefined, change: Change) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      yield* Effect.sync(() => checkStill(asker));
      if (marked !== undefined) {
        const now = yield* marked.now;
        if (now === undefined) return "gone" satisfies ProfileChange;
        if (now !== marked.shown) return "changedSince" satisfies ProfileChange;
      }
      return yield* Effect.as(change, "done" satisfies ProfileChange);
    });
    return yield* sql.withTransaction(changing);
  }).pipe(Effect.catchTags({ NotInProfile: gone, EntryNotFound: gone, CvsNotNamed: since }));

/** The row `id`, which the phone showed with the mark `shown`. */
const row = (id: string, shown: string): Marked => ({
  now: Effect.map(listEntries, (rows) => {
    const found = withId(rows, id);
    return found && rowSeen(found);
  }),
  shown,
});

/** The calls of a phone on the person's profile, as profile-ipc.ts serves them. `removed` runs after a
 * removal, as it does after one on the computer. */
export function phoneProfile(workspace: Workspace, removed: () => Promise<void>) {
  const reads = async <T, E>(asker: Asker, reading: Effect.Effect<T, E, SqlClient.SqlClient>) => {
    const read = await workspace(atOnce(reading));
    checkStill(asker);
    return read;
  };
  const changes = (asker: Asker, marked: Marked | undefined, change: Change) =>
    workspace(changed(asker, marked, change));
  return {
    read: (_: undefined, asker: Asker) => reads(asker, readProfile),
    row: (id: string, asker: Asker) => reads(asker, readRow(id)),
    contact: (input: Input<"contact">, asker: Asker) => {
      const now = Effect.map(loadProfile, contactSeen);
      return changes(asker, { now, shown: input.mark }, saveContact(input));
    },
    preferences: ({ mark: shown, ...given }: Input<"preferences">, asker: Asker) => {
      const now = Effect.map(loadProfile, preferencesSeen);
      return changes(asker, { now, shown }, savePreferences(given));
    },
    job: (input: Input<"job">, asker: Asker) =>
      changes(asker, "mark" in input ? row(input.jobId, input.mark) : undefined, saveJob(input)),
    work: (input: Input<"work">, asker: Asker) =>
      changes(asker, row(input.jobId, input.mark), saveJobWork(input)),
    entry: (input: Input<"entry">, asker: Asker) => {
      const marked = "mark" in input ? row(input.entryId, input.mark) : undefined;
      return changes(asker, marked, saveEntry(input));
    },
    study: (input: Input<"study">, asker: Asker) => {
      const marked = "mark" in input ? row(input.studyId, input.mark) : undefined;
      return changes(asker, marked, saveStudy(input));
    },
    certification: (input: Input<"certification">, asker: Asker) => {
      const marked = "mark" in input ? row(input.certificationId, input.mark) : undefined;
      return changes(asker, marked, saveCertification(input));
    },
    remove: async ({ id, mark: shown }: Input<"remove">, asker: Asker) => {
      const now = Effect.map(goesNow(id), (goes) => goes && removalSeen(goes));
      const end = await changes(asker, { now, shown }, removeRow(id));
      if (end === "done") await removed();
      return end;
    },
  };
}
