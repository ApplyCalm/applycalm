// The person's applications as the main process lists them for the Applications page (PRD,
// Screens), in the page's own words for each status and route.
import { CalendarDay } from "@applycalm/core/calendar-day";
import { Schema } from "effect";

/** Where an application stands, in the page's words. */
export const StatusSchema = Schema.Literals([
  "inbox",
  "inProgress",
  "needsYou",
  "ready",
  "applied",
  "interview",
  "offer",
  "archived",
]);
export type Status = typeof StatusSchema.Type;

export const ListedApplicationSchema = Schema.Struct({
  id: Schema.String,
  /** Empty until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  role: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  /** The link the person gave, if they gave one. */
  sourceUrl: Schema.NullOr(Schema.String),
  /** Empty until the agent finds the way to apply. */
  route: Schema.NullOr(Schema.Literals(["site", "board", "email"])),
  status: StatusSchema,
  /** When the application last changed. */
  changedAt: Schema.String,
  /** When ApplyCalm found the job's posting closed (ARCHITECTURE §6.3). */
  postingClosedAt: Schema.NullOr(Schema.String),
  /** When it was sent. Left out while it was not, and once the person took it back to work. */
  sentAt: Schema.optionalKey(Schema.String),
  /** The day of its follow-up reminder. Left out when it has none. */
  followUpOn: Schema.optionalKey(CalendarDay),
  /** Whether the person can fork it now (docs/T3_FEATURES.md §2). */
  forkable: Schema.optionalKey(Schema.Literal(true)),
  /** The applications for one job share this, once one of them is a fork. */
  family: Schema.optionalKey(Schema.String),
  /** The application it is a fork of, by its id, while that one is kept. */
  cameFrom: Schema.optionalKey(Schema.String),
  /** It began as a fork, also of one that was deleted since. */
  fork: Schema.optionalKey(Schema.Literal(true)),
});
export type ListedApplication = typeof ListedApplicationSchema.Type;

/** Every application, the one changed last first. */
export const parseListedApplications = Schema.decodeUnknownSync(
  Schema.Array(ListedApplicationSchema),
);
