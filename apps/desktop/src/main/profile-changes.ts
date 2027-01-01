// The changes of the person's profile, from the computer's own page and from a phone (ARCHITECTURE §8).
// Each names the mark of what the person was shown, which is compared in the transaction that saves it.
import { cvsSendingOwn } from "@applycalm/core/cv-originals";
import { listCvs } from "@applycalm/core/cvs";
import type { ProfileChange } from "@applycalm/core/phone-link/profile";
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
  goesWith,
  preferencesSeen,
  removalSeen,
  rowSeen,
  setupSeen,
} from "@applycalm/core/profile-seen";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { CvMarkSchema } from "../shared/cvs.ts";
import { type ProfileMarks, SetupFactsSchema } from "../shared/profile.ts";
import { type Asker, checkStill } from "./asker.ts";
import { profileView } from "./profile-view.ts";
import {
  removeRow,
  saveCertification,
  saveContact,
  saveEntry,
  saveJob,
  saveJobWork,
  savePreferences,
  saveSetupFacts,
  saveStudy,
} from "./profile-store.ts";
import type { Workspace } from "./workspace.ts";

const mark = CvMarkSchema;
const { studyId: _study, ...study } = StudyInputSchema.fields;
const { certificationId: _certification, ...certification } = CertificationInputSchema.fields;

/** What each call takes. What changes a row that is there has to name its mark, and a new row has
 * none. */
export const ProfileChangeInputs = {
  contact: Schema.Struct({ ...ContactInputSchema.fields, mark }),
  setup: Schema.Struct({ ...SetupFactsSchema.fields, mark }),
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
type Input<Call extends keyof typeof ProfileChangeInputs> =
  (typeof ProfileChangeInputs)[Call]["Type"];

const withId = (rows: readonly StoredEntry[], id: string) =>
  rows.find((row) => String(row.id) === id);

/** What a removal of row `id` takes with it now, or undefined when there is no such row. */
export const goesNow = (id: string) =>
  Effect.gen(function* () {
    const rows = yield* listEntries;
    const row = withId(rows, id);
    return row && goesWith(row, rows, yield* listCvs);
  });

/** My profile as the computer's page reads it, with the mark of each part a form there changes. Run it
 * at one moment. */
export const readMarked = Effect.gen(function* () {
  const [saved, rows, cvs] = [yield* loadProfile, yield* listEntries, yield* listCvs];
  const marks: ProfileMarks = {
    contact: contactSeen(saved),
    preferences: preferencesSeen(saved),
    setup: setupSeen(saved),
    rows: Object.fromEntries(
      rows.map((row) => [
        String(row.id),
        { row: rowSeen(row), removal: removalSeen(goesWith(row, rows, cvs)) },
      ]),
    ),
  };
  return { ...profileView(saved, rows, cvs), marks };
});

type Fault = Effect.Error<ReturnType<typeof saveEntry | typeof saveSetupFacts>>;
type Change = Effect.Effect<unknown, Fault, SqlClient.SqlClient>;
interface Marked {
  /** The mark of it now, or undefined when it is not there. */
  readonly now: Effect.Effect<string | undefined, Fault, SqlClient.SqlClient>;
  /** The mark of what the person was shown. */
  readonly shown: string;
}

/** Makes `change`, and tells which CVs no longer send their own file after it. */
const stopping = (change: Change) =>
  Effect.gen(function* () {
    const before = new Set(yield* cvsSendingOwn);
    yield* change;
    for (const cv of yield* cvsSendingOwn) before.delete(cv);
    const cvs = (yield* listCvs).filter(({ id }) => before.has(id));
    const stopped = cvs
      .toSorted((one, other) => one.id - other.id)
      .map(({ id, name }) => ({ id: String(id), name }));
    return { stopped } satisfies ProfileChange;
  });

const since = () => Effect.succeed("changedSince" as const);
const gone = () => Effect.succeed("gone" as const);

/** Runs `change` when what it is about is still as the person was shown it, or is new. An entry that
 * other CVs show by now, or ones with other names, is a change too. */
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
      return yield* stopping(change);
    });
    return yield* sql.withTransaction(changing);
  }).pipe(Effect.catchTags({ NotInProfile: gone, EntryNotFound: gone, CvsNotNamed: since }));

/** The row `id`, which the person was shown with the mark `shown`. */
const row = (id: string, shown: string): Marked => ({
  now: Effect.map(listEntries, (rows) => {
    const found = withId(rows, id);
    return found && rowSeen(found);
  }),
  shown,
});

/** The changes of the person's profile, as profile-ipc.ts serves them. `removed` runs after a
 * removal. */
export function profileChanges(workspace: Workspace, removed: () => Promise<void>) {
  const changes = (asker: Asker, marked: Marked | undefined, change: Change) =>
    workspace(changed(asker, marked, change));
  return {
    contact: (input: Input<"contact">, asker: Asker) => {
      const now = Effect.map(loadProfile, contactSeen);
      return changes(asker, { now, shown: input.mark }, saveContact(input));
    },
    /** The set-up shows some contact facts and the job preferences, and names one mark of them all. */
    setup: (input: Input<"setup">, asker: Asker) => {
      const now = Effect.map(loadProfile, setupSeen);
      return changes(asker, { now, shown: input.mark }, saveSetupFacts(input));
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
    remove: async ({ id, mark: shown }: Input<"remove">, asker: Asker): Promise<ProfileChange> => {
      const now = Effect.map(goesNow(id), (goes) => goes && removalSeen(goes));
      const end = await changes(asker, { now, shown }, removeRow(id));
      if (typeof end !== "string") await removed();
      return end;
    },
  };
}
