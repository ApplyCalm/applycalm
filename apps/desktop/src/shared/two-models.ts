// "Tailor with two models" (docs/T3_FEATURES.md, row 36): what the page asks for with one press, and
// the two versions of the CV it then shows side by side for the person to keep one.
import { LanguageCode } from "@applycalm/core/languages";
import { Schema } from "effect";
import { ListedApplicationSchema } from "./applications.ts";
import { NoBringBackSchema } from "./forks.ts";
import { ApplicationIdSchema, CvChoiceSchema, NamedAgentSchema } from "./job.ts";
import { AgentSchema } from "./settings.ts";
import { TailoredCvSchema } from "./tailored-cv.ts";

export const TWO_MODEL_CHANNELS = {
  tailorWithTwo: "job:tailor-with-two",
  compareCvs: "job:compare-cvs",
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

const VersionSchema = Schema.Struct({
  id: ListedApplicationSchema.fields.id,
  /** Null until the agent reads the job. */
  name: Schema.NullOr(Schema.String),
  /** The agent that made it, or null for a copy of the other's. */
  agent: Schema.NullOr(NamedAgentSchema),
  card: TailoredCvSchema,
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

export const parseTwoModelsAnswer = Schema.decodeUnknownSync(TwoModelsAnswerSchema);
export const parseCvPair = Schema.decodeUnknownSync(CvPairSchema);

/** The part of what the preload script gives the page that has two models tailor one CV. */
export interface TwoModelCalls {
  /** Has two models tailor the CV of the waiting card, one after the other. */
  readonly tailorWithTwo: (ask: TwoModelsAsk) => Promise<TwoModelsAnswer>;
  /** Reads the two versions to compare from either of their applications. */
  readonly compareCvs: (application: string) => Promise<CvPair>;
}
