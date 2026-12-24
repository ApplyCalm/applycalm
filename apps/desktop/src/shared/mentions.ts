// What the message box asks of what a message may mention with "@": the things to offer, and what
// the agent is given of one (docs/T3_FEATURES.md §3).
import { Mention } from "@applycalm/core/mentions";
import { Schema } from "effect";
import { StatusSchema } from "./applications.ts";
import { ApplicationIdSchema } from "./job.ts";

export const MENTION_CHANNELS = { offered: "job:mentions", facts: "job:mention-facts" } as const;

/** Something a message to `application` mentions. */
export const MentionAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  mention: Mention,
});
export type MentionAsk = typeof MentionAskSchema.Type;

/** What the agent is given of a mention, or that it gets nothing, and why. */
const ShownFactsSchema = Schema.Union([
  Schema.Struct({
    source: Schema.Literal("application"),
    company: Schema.String,
    role: Schema.String,
    status: StatusSchema,
    savedAnswers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
  }),
  Schema.Struct({
    source: Schema.Literal("profile"),
    entry: Schema.Struct({
      title: Schema.String,
      org: Schema.String,
      /** Each a month, such as 2021-03. */
      startDate: Schema.NullOr(Schema.String),
      endDate: Schema.NullOr(Schema.String),
      bullets: Schema.Array(Schema.String),
      skills: Schema.Array(Schema.String),
      useInCvs: Schema.Boolean,
    }),
  }),
  Schema.Struct({
    source: Schema.Literals(["profile", "application"]),
    gone: Schema.Literal(true),
    why: Schema.Literals(["deleted", "renamed", "private", "site"]),
  }),
]);
export type ShownFacts = typeof ShownFactsSchema.Type;

export const parseMentions = Schema.decodeUnknownSync(Schema.Array(Mention));
export const parseShownFacts = Schema.decodeUnknownSync(ShownFactsSchema);

/** The mentions' part of what the preload script gives the page. */
export interface MentionCalls {
  /** What a message to `application` may mention: the applications, then the profile's entries. */
  readonly offeredMentions: (application: string) => Promise<readonly Mention[]>;
  /** What the agent would be given of a mention now. */
  readonly mentionFacts: (ask: MentionAsk) => Promise<ShownFacts>;
}
