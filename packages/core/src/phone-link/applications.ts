// The person's applications as a phone lists them, and what it starts from a job link. A row holds
// no address, note, answer or word of a CV. What each one at work waits for comes with `needsYou`.
import { Schema } from "effect";
import { Application } from "./fields.ts";

/** The most applications one answer holds. The phone asks for the rest after the last of them. */
export const LISTED_AT_ONCE = 500;

/** Where a row stands in the list, which has the one changed last first. */
const Row = { application: Application, changedAt: Schema.String };

export const ListAsked = Schema.Struct({
  /** The last row the phone has of this list, or null for the first part. */
  after: Schema.NullOr(Schema.Struct(Row)),
});
export type ListAsked = typeof ListAsked.Type;

/** One row of the list. */
export const Listed = Schema.Struct({
  ...Row,
  /** Null until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
  /** As the Applications page has it. */
  status: Schema.Literals([
    "inbox",
    "inProgress",
    "needsYou",
    "ready",
    "applied",
    "interview",
    "offer",
    "archived",
  ]),
  /** The posting closed, so the agent works on it no more. */
  closed: Schema.optionalKey(Schema.Literal(true)),
});

export const PhoneApplications = Schema.Struct({
  applications: Schema.Array(Listed),
  /** How many there are in all parts, so a phone that holds another number reads them anew. */
  total: Schema.Int,
  /** Whether more come after the last of these. */
  more: Schema.Boolean,
});
export type PhoneApplications = typeof PhoneApplications.Type;

/** What a link the phone sent did. */
export const LinkStarted = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("started"), application: Application }),
  /** The link has an application already, so nothing started. */
  Schema.Struct({ kind: Schema.Literal("already"), application: Application }),
  Schema.Struct({ kind: Schema.Literal("notLink") }),
]);
export type LinkStarted = typeof LinkStarted.Type;
