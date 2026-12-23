// A message of the person's as the feed shows it: its words, its files, and what became of it.
import { Schema } from "effect";

/** Files the person sent, by number and name. A picture's bytes are asked for one by one. */
const FileSchema = Schema.Struct({ id: Schema.Int, name: Schema.String });
const DocumentSchema = Schema.Struct({ ...FileSchema.fields, size: Schema.Int });
export const ShownFilesSchema = Schema.Struct({
  pictures: Schema.Array(FileSchema),
  otherFiles: Schema.optionalKey(Schema.Array(FileSchema)),
  documents: Schema.optionalKey(Schema.Array(DocumentSchema)),
});
export type ShownFiles = typeof ShownFilesSchema.Type;

export const ShownMessageSchema = Schema.Struct({
  text: Schema.String,
  sentAt: Schema.String,
  ...ShownFilesSchema.fields,
  /** The number a queued one is changed or taken back by, while no turn has read it. */
  queued: Schema.optionalKey(Schema.Int),
  /** The run that read it, and when, if it was sent into that run. */
  run: Schema.optionalKey(Schema.Int),
  steeredAt: Schema.optionalKey(Schema.String),
});
