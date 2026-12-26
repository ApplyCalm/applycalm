// "Tailor with two models" (docs/T3_FEATURES.md, row 36): what the page asks for with one press, and
// the two versions of the CV it then shows side by side for the person to keep one.
import { LanguageCode } from "@applycalm/core/languages";
import { Schema } from "effect";
import { ListedApplicationSchema } from "./applications.ts";
import { NoBringBackSchema } from "./forks.ts";
import { Dropped } from "./cv-ask.ts";
import { ApplicationIdSchema, CvChoiceSchema, NamedAgentSchema } from "./job.ts";
import { AgentSchema } from "./settings.ts";
import { TailoredCvSchema } from "./tailored-cv.ts";

export const TWO_MODEL_CHANNELS = {
  tailorWithTwo: "job:tailor-with-two",
  compareCvs: "job:compare-cvs",
  keepCv: "job:keep-cv-version",
} as const;

// As long as an address the agent may record (core's runs.ts).
const AddressSchema = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000));

export const TwoModelsAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  cv: CvChoiceSchema.fields.cv,
  language: LanguageCode,
  /** The form whose whole address the page showed, which the press confirms for the copy too. */
  site: Schema.NullOr(Schema.Struct({ address: AddressSchema, board: Schema.Boolean })),
  first: AgentSchema,
  second: AgentSchema,
});
export type TwoModelsAsk = typeof TwoModelsAskSchema.Type;

/** "changed" when nothing started, as what the page showed no longer holds. */
const TwoModelsAnswerSchema = Schema.Literals(["started", "changed"]);
export type TwoModelsAnswer = typeof TwoModelsAnswerSchema.Type;

/** Tells a version from any other of its application (main/cv-versions.ts). */
const RevisionSchema = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(100));

const VersionSchema = Schema.Struct({
  id: ListedApplicationSchema.fields.id,
  /** Null until the agent reads the job. */
  name: Schema.NullOr(Schema.String),
  /** The agent that wrote it, also where it was brought from, or null once that can't be known. */
  agent: Schema.NullOr(NamedAgentSchema),
  card: TailoredCvSchema,
  revision: RevisionSchema,
  /** Which proposal of changes it is, whose switches the page holds (shared/cv-ask.ts). */
  proposal: Schema.Int,
  /** The changes the person kept, by their places, once they approved it. */
  kept: Schema.optionalKey(Schema.Array(Schema.Int)),
  /** The changes the app keeps as off while it waits (core's page-waits.ts). */
  off: Schema.optionalKey(Schema.Array(Schema.Int)),
});
export type CvVersion = typeof VersionSchema.Type;

/** The version of an application and the one of its fork, or null once there are no two. */
const CvPairSchema = Schema.NullOr(
  Schema.Struct({
    first: VersionSchema,
    fork: VersionSchema,
    /** Why the fork's version can't take the place of the first one's now, if so. */
    refused: Schema.optionalKey(NoBringBackSchema),
  }),
);
export type CvPair = typeof CvPairSchema.Type;

/** The version to keep, and the two as the person read them, with what is off in the fork's. */
export const KeepCvAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  kept: Schema.Literals(["first", "fork"]),
  revisions: Schema.Struct({ first: RevisionSchema, fork: RevisionSchema }),
  off: Dropped,
});
export type KeepCvAsk = typeof KeepCvAskSchema.Type;

/** "changed" when either is not as shown any more, "refused" when the fork's can't go there now. */
const KeepCvAnswerSchema = Schema.Literals(["kept", "changed", "refused"]);
export type KeepCvAnswer = typeof KeepCvAnswerSchema.Type;

export const parseKeepCvAnswer = Schema.decodeUnknownSync(KeepCvAnswerSchema);
export const parseTwoModelsAnswer = Schema.decodeUnknownSync(TwoModelsAnswerSchema);
export const parseCvPair = Schema.decodeUnknownSync(CvPairSchema);

/** The part of what the preload script gives the page that has two models tailor one CV. */
export interface TwoModelCalls {
  /** Has two models tailor the CV of the waiting card, one after the other. */
  readonly tailorWithTwo: (ask: TwoModelsAsk) => Promise<TwoModelsAnswer>;
  /** Reads the two versions to compare from either of their applications. */
  readonly compareCvs: (application: string) => Promise<CvPair>;
  /** Keeps one of the two in the first application, unless either changed since it was read. */
  readonly keepCvVersion: (ask: KeepCvAsk) => Promise<KeepCvAnswer>;
}
