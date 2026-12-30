// A message of the person's as the feed shows it: its words, its files, and what became of it.
import { Mentions } from "@applycalm/core/mentions";
import { PointedFields } from "@applycalm/core/message-fields";
import { Schema } from "effect";
import { LookedApplication } from "./looked-at.ts";

/** Files the person sent, by number and name. A picture's bytes are asked for one by one. */
const FileSchema = Schema.Struct({ id: Schema.Int, name: Schema.String });
const DocumentSchema = Schema.Struct({ ...FileSchema.fields, size: Schema.Int });
export const ShownFilesSchema = Schema.Struct({
  pictures: Schema.Array(FileSchema),
  otherFiles: Schema.optionalKey(Schema.Array(FileSchema)),
  documents: Schema.optionalKey(Schema.Array(DocumentSchema)),
});
export type ShownFiles = typeof ShownFilesSchema.Type;
export type ShownFields = typeof PointedFields.Type;
export type ShownMentions = typeof Mentions.Type;

/** What a message names: the fields of the page they pointed at for it, and what it mentions. */
export const MessageNames = {
  fields: Schema.optionalKey(PointedFields),
  mentions: Schema.optionalKey(Mentions),
};

export const ShownMessageSchema = Schema.Struct({
  text: Schema.String,
  sentAt: Schema.String,
  ...ShownFilesSchema.fields,
  ...MessageNames,
  /**
   * The application whose agent wrote it, which the person sent on, or 0 once that one is deleted.
   * None for the person's own. `writer` has its names while the person still has it.
   */
  by: Schema.optionalKey(Schema.Int),
  writer: Schema.optionalKey(LookedApplication),
  /** The number a queued one is changed or taken back by, while no turn has read it. */
  queued: Schema.optionalKey(Schema.Int),
  /** The run that read it. */
  run: Schema.optionalKey(Schema.Int),
  /**
   * For one sent into that run: when its agent got it, how often the agent had spoken by then, and
   * its turn among such messages. The store goes by the last two as well (core message-rewind.ts).
   */
  steered: Schema.optionalKey(
    Schema.Struct({ at: Schema.String, words: Schema.Int, nth: Schema.Int }),
  ),
  /** The clear that took it, by its number, for one no later turn is told. */
  clear: Schema.optionalKey(Schema.Int),
  /** The number "Edit from here" names it by, for one a turn read and no clear took. */
  editFrom: Schema.optionalKey(Schema.Int),
});

const FeedPlaceSchema = { run: Schema.Int, words: Schema.Int };

/**
 * A `/clear` of the person: when, the last run by then, or 0, and how often that run's agent had
 * spoken. Its place comes from the runs, as the clock can be set back. One made by "Edit from here"
 * took only what stands `from` a place on.
 */
const ClearSchema = Schema.Struct({
  id: Schema.Int,
  at: Schema.String,
  ...FeedPlaceSchema,
  from: Schema.optionalKey(Schema.Struct(FeedPlaceSchema)),
});

/** What an application's page is told of the person's clears. */
export const clearFields = {
  /** Each time the person cleared what was said, the first first. */
  clears: Schema.optionalKey(Schema.Array(ClearSchema)),
  /** Whether anything was said since, which /clear keeps from the next turn. */
  canClear: Schema.optionalKey(Schema.Boolean),
};

/** The application whose agent wrote a message, or one the person deleted since. */
export type Writer = LookedApplication | "deleted";
