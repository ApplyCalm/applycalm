// A message the person wrote and put aside, as T3 Code's stash holds one (promptStashStore.ts).
import { Schema } from "effect";
import { Mentions } from "./mentions.ts";
import { FIELDS_MOST, PointedField } from "./message-fields.ts";

/** T3 Code's bound on a stash. Each application has its own. */
export const STASH_MOST = 100;
// A draft may be longer than a message can be sent, and is still the person's to keep.
export const STASHED_TEXT_MAX = 100_000;

/** What the box held: its words, the fields the person pointed at and what they mentioned. */
export const StashedDraft = Schema.Struct({
  text: Schema.String.check(Schema.isMaxLength(STASHED_TEXT_MAX)),
  fields: Schema.Array(PointedField).check(Schema.isMaxLength(FIELDS_MOST)),
  /** Left out with none, as in a draft of an earlier build. */
  mentions: Schema.optionalKey(Mentions),
});
export type StashedDraft = typeof StashedDraft.Type;

export const StashedId = Schema.String.check(Schema.isPattern(/^[0-9a-f-]{36}$/));

export const StashedMessage = Schema.Struct({
  id: StashedId,
  /** When it was put aside, as an ISO date. One that is no date would break the list's drawing. */
  at: Schema.String.check(Schema.makeFilter((text) => !Number.isNaN(Date.parse(text)))),
  ...StashedDraft.fields,
});
export type StashedMessage = typeof StashedMessage.Type;

/** The messages put aside in an application, the newest first. */
export const Stash = Schema.Array(StashedMessage).check(Schema.isMaxLength(STASH_MOST));
export type Stash = typeof Stash.Type;
