// The person's profile as a phone reads and changes it (ARCHITECTURE §8). It is apart from the
// desktop's own view, so that one can change without breaking a phone.
import { Schema } from "effect";
import { Preferences } from "../preferences.ts";

const Texts = Schema.Array(Schema.String);
/** A thing of the person's by its number and name. */
const Named = Schema.Struct({ id: Schema.String, name: Schema.String });
export type Named = typeof Named.Type;

/** Names what the person read. A change that names another is refused. */
const mark = Schema.String;

/** An entry, and whether the person keeps it out of tailored CVs. */
const Listed = Schema.Struct({
  ...Named.fields,
  keptOut: Schema.optionalKey(Schema.Literal(true)),
});

/** Each fact is left out until the person gives it. */
const Contact = Schema.Struct({
  name: Schema.String,
  headline: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  phone: Schema.optionalKey(Schema.String),
  place: Schema.optionalKey(Schema.String),
  notice: Schema.optionalKey(Schema.String),
  links: Texts,
  rightToWork: Texts,
  languages: Texts,
});

/** When a job or a study was. An import may have left out either year. */
const years = { from: Schema.optionalKey(Schema.Number), to: Schema.optionalKey(Schema.Number) };
const job = { id: Schema.String, company: Schema.String, role: Schema.String, ...years };
const study = { id: Schema.String, what: Schema.String, where: Schema.String, ...years };
const certification = {
  id: Schema.String,
  name: Schema.String,
  issuer: Schema.String,
  year: Schema.optionalKey(Schema.Number),
};

/** The whole profile by its names and years. A job and an entry hold none of their lines here. */
export const PhoneProfile = Schema.Struct({
  /** Left out until the person saves their contact facts. */
  contact: Schema.optionalKey(Contact),
  /** What they look for, with the salary, left out until they give any of it. */
  preferences: Schema.optionalKey(Preferences),
  marks: Schema.Struct({ contact: mark, preferences: mark }),
  jobs: Schema.Array(
    Schema.Struct({
      ...job,
      /** An import kept lines or skills on the job itself. */
      work: Schema.optionalKey(Schema.Literal(true)),
      entries: Schema.Array(Listed),
    }),
  ),
  /** The entries an import saved at a company with no job on the profile. */
  others: Schema.Array(Schema.Struct({ ...Listed.fields, company: Schema.String })),
  studies: Schema.Array(Schema.Struct(study)),
  certifications: Schema.Array(Schema.Struct(certification)),
});
export type PhoneProfile = typeof PhoneProfile.Type;

/** What every row has: its marks, and the CVs that lose something when it goes. */
const row = {
  mark,
  removal: Schema.Struct({ mark, cvs: Schema.Array(Named) }),
};
const words = { text: Schema.String, skills: Texts };

/** One row with all it says, or null when it is not there any more. */
export const PhoneProfileRow = Schema.NullOr(
  Schema.Union([
    Schema.Struct({
      kind: Schema.Literal("job"),
      ...job,
      ...words,
      /** The entries that go with it when it is removed. */
      entries: Schema.Array(Named),
      ...row,
    }),
    Schema.Struct({
      kind: Schema.Literal("entry"),
      ...Named.fields,
      ...words,
      company: Schema.String,
      /** The job it is under, or null for one an import saved without. */
      job: Schema.NullOr(Schema.Struct({ id: Schema.String, role: Schema.String })),
      /** The agent may use it in tailored CVs. */
      useInCvs: Schema.Boolean,
      ...row,
    }),
    Schema.Struct({ kind: Schema.Literal("study"), ...study, ...row }),
    Schema.Struct({ kind: Schema.Literal("certification"), ...certification, ...row }),
  ]),
);
export type PhoneProfileRow = NonNullable<typeof PhoneProfileRow.Type>;

/** What a change came to, from the computer's own page too. */
export const ProfileChange = Schema.Union([
  /** It is saved. `stopped` are the CVs whose own file went to employers until then, and no longer
   * does, as it lacks the change. ApplyCalm's PDF goes now. */
  Schema.Struct({ stopped: Schema.Array(Named) }),
  /** It is another than the person was shown, so nothing changed. */
  Schema.Literals(["changedSince", "gone"]),
]);
export type ProfileChange = typeof ProfileChange.Type;
