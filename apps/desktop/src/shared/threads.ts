// Shared schemas for thread organization (pin, snooze, settle) and cross-application search.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const ThreadStateSchema = Schema.Struct({
  applicationId: Schema.String,
  pinned: Schema.Boolean,
  snoozedUntil: Schema.NullOr(Schema.String),
  settledAt: Schema.NullOr(Schema.String),
  /** The job search it is in, or null for none (searches.ts). */
  searchId: Schema.NullOr(Schema.String),
});
export type ThreadState = typeof ThreadStateSchema.Type;
export const parseThreadStates = Schema.decodeUnknownSync(Schema.Array(ThreadStateSchema));

export const SEARCH_QUERY_MAX = 200;
export const SearchQuerySchema = Schema.String.check(Schema.isMaxLength(SEARCH_QUERY_MAX));
export const parseMatchedIds = Schema.decodeUnknownSync(Schema.Array(Schema.String));

export const PinInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  pinned: Schema.Boolean,
});
export type PinInput = typeof PinInputSchema.Type;

export const SettleInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  settled: Schema.Boolean,
});
export type SettleInput = typeof SettleInputSchema.Type;

const ISO_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const IsoTimestampSchema = Schema.String.check(Schema.isPattern(ISO_UTC_TIMESTAMP)).check(
  Schema.makeFilter((value) => Number.isFinite(Date.parse(value))),
);

export const SnoozeInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  until: Schema.NullOr(IsoTimestampSchema),
});
export type SnoozeInput = typeof SnoozeInputSchema.Type;
