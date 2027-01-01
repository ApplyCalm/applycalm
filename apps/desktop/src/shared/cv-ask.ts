// What Send comments and the switches of the CV changes card send to the main process.
import { COMMENT_MAX as CV_COMMENT_MAX } from "@applycalm/core/phone-side/cv-review";
import type { RunEvent } from "@applycalm/core/run-events";
import { Schema } from "effect";
import { ApplicationIdSchema, CvRevision, type FeedEvent } from "./job.ts";

/**
 * Which proposal of changes `events` stand at, whose switches and comments stay with it: how many
 * times the agent proposed, counted anew from the time of the last CV brought from a copy.
 */
export function proposalOf(events: readonly (FeedEvent | RunEvent)[]): number {
  const proposed = events.filter((event) => event.kind === "tailor");
  const last = proposed.findLastIndex((event) => event.brought !== undefined);
  const brought = proposed[last];
  return proposed.length + (brought === undefined ? 0 : Date.parse(brought.at) - last);
}

export { CV_COMMENT_MAX };

const ChangeIndex = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
/** The places of the changes the person turned off. */
export const Dropped = Schema.Array(ChangeIndex).check(Schema.isMaxLength(100));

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
