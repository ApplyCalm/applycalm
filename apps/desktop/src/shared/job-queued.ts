// A message the person sent that no turn has read yet, which they can change or take back.
import { Schema } from "effect";
import { AgentMessageSchema, ApplicationIdSchema } from "./job.ts";

/**
 * A queued message as the page names it: by its number, and by when it was sent, as a removed
 * message's number goes to a later one.
 */
export const QueuedMessageSchema = Schema.Struct({
  application: ApplicationIdSchema,
  message: Schema.Int,
  sentAt: Schema.String,
});
export type QueuedMessage = typeof QueuedMessageSchema.Type;
export const QueuedEditSchema = Schema.Struct({
  ...QueuedMessageSchema.fields,
  text: AgentMessageSchema.fields.text,
});
export type QueuedEdit = typeof QueuedEditSchema.Type;
