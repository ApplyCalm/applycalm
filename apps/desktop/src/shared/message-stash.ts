// The messages the person put aside in an application, as the page asks for them.
import { Stash, StashedDraft, StashedId } from "@applycalm/core/stashed-message";
import { Schema } from "effect";
import { ApplicationIdSchema } from "./job.ts";

export const STASH_CHANNELS = {
  read: "job:stash",
  put: "job:stash-put",
  drop: "job:stash-drop",
} as const;

/** What the box held, to put aside in its application. */
export const PutAsideSchema = Schema.Struct({
  application: ApplicationIdSchema,
  ...StashedDraft.fields,
});
export type PutAside = typeof PutAsideSchema.Type;

/** A message put aside, to take out of the list. */
export const DropStashedSchema = Schema.Struct({ application: ApplicationIdSchema, id: StashedId });
export type DropStashed = typeof DropStashedSchema.Type;

export const parseStash = Schema.decodeUnknownSync(Stash);

/** The stash's part of what the preload script gives the page. Each call answers with the list. */
export interface StashCalls {
  readonly stashedMessages: (application: string) => Promise<Stash>;
  /** Fails when the message is not kept, as when the list is full. */
  readonly putMessageAside: (draft: PutAside) => Promise<Stash>;
  readonly dropStashed: (of: DropStashed) => Promise<Stash>;
}
