// A message the person sent that no turn has read yet, which they can change or take back.
import { Schema } from "effect";
import { AgentMessageSchema, ApplicationIdSchema } from "./job.ts";

/**
 * A message as the page names it: by its number, and by when it was sent, as a removed message's
 * number goes to a later one.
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

/** What the page's bridge (bridge.ts) does to messages already sent. */
export interface MessageCalls {
  /** Changes the words of a queued message. Gives false when a turn read it first. */
  readonly editJobMessage: (edit: QueuedEdit) => Promise<boolean>;
  /** Takes back a queued message with its files. Gives false when a turn read it first. */
  readonly removeJobMessage: (of: QueuedMessage) => Promise<boolean>;
  /** Sends a queued message into the turn at work. Gives false when no turn takes words now. */
  readonly steerJobMessage: (of: QueuedMessage) => Promise<boolean>;
  /**
   * No later turn is told what was said so far, which the feed keeps. Gives false when nothing was
   * said since the last clear.
   */
  readonly clearJobMessages: (application: string) => Promise<boolean>;
}

export interface RewindCalls {
  /**
   * "Edit from here": no later turn is told a message a turn read, or anything said after it. Gives
   * false when that can't be now, as while a turn works or something waits for the person's answer.
   */
  readonly rewindJobMessage: (of: QueuedMessage) => Promise<boolean>;
}
