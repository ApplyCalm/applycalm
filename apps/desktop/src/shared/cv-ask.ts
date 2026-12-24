// What Send comments and the switches of the CV changes card send to the main process.
import { Schema } from "effect";
import { ApplicationIdSchema, CvRevision } from "./job.ts";

/** The longest comment the person may write on one change of the CV. */
export const CV_COMMENT_MAX = 500;

const ChangeIndex = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
/** The places of the changes the person turned off. */
const Dropped = Schema.Array(ChangeIndex).check(Schema.isMaxLength(100));

/** The person's Send comments: a comment on each change they want otherwise, and those turned off. */
export const CvAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  revision: CvRevision,
  comments: Schema.Array(
    Schema.Struct({
      index: ChangeIndex,
      text: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(CV_COMMENT_MAX)),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
  dropped: Dropped,
});
export type CvAsk = typeof CvAskSchema.Type;

/** The switches as they stand, once the person moved one after Send comments. */
export const CvSwitchesSchema = Schema.Struct({
  application: ApplicationIdSchema,
  /** The changes they are of. A phone names it, as its call can come after others were proposed. */
  revision: Schema.optionalKey(CvRevision),
  dropped: Dropped,
});
export type CvSwitches = typeof CvSwitchesSchema.Type;
