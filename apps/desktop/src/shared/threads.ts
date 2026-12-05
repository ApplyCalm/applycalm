// Shared schemas for thread organization (pin, snooze) and cross-application search.
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const ThreadStateSchema = Schema.Struct({
  applicationId: Schema.String,
  pinned: Schema.Boolean,
  snoozedUntil: Schema.NullOr(Schema.String),
  settledAt: Schema.NullOr(Schema.String),
  archivedAt: Schema.NullOr(Schema.String),
});
export type ThreadState = typeof ThreadStateSchema.Type;
export const parseThreadStates = Schema.decodeUnknownSync(Schema.Array(ThreadStateSchema));

export const SearchQuerySchema = Schema.String.check(Schema.isMaxLength(200));
export const parseMatchedIds = Schema.decodeUnknownSync(Schema.Array(Schema.String));

export const PinInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  pinned: Schema.Boolean,
});
export type PinInput = typeof PinInputSchema.Type;

export const SnoozeInputSchema = Schema.Struct({
  application: ApplicationIdSchema,
  until: Schema.NullOr(Schema.String.check(Schema.isMaxLength(40))),
});
export type SnoozeInput = typeof SnoozeInputSchema.Type;
