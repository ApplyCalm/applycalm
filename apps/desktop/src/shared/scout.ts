// The employers a person follows and their new jobs, as the page sees them (ROADMAP, Phase 5;
// ARCHITECTURE §6.4).
import { JobSystem, ListProblem } from "@applycalm/core/followed-employers";
import { Schema } from "effect";
import { SearchIdSchema } from "./searches.ts";
import { ApplicationIdSchema } from "./job.ts";

export const WORDS_MAX = 120;
export const ADDRESS_MAX = 2000;
/** More employers than anyone follows. */
export const EMPLOYERS_MAX = 1000;

const RowId = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));
export const EmployerIdSchema = RowId;
export const FoundJobIdSchema = RowId;

const FoundJobSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  /** Empty when the list names no place. */
  place: Schema.String,
  foundAt: Schema.String,
});

const FollowedEmployerSchema = Schema.Struct({
  id: Schema.String,
  system: JobSystem,
  name: Schema.String,
  words: Schema.String,
  /** When its list was last read, or null before the first time. */
  readAt: Schema.NullOr(Schema.String),
  /** The first moment its list may be asked for again. */
  dueAt: Schema.String,
  /** Why the last request for the list gave none. */
  problem: Schema.NullOr(ListProblem),
  jobs: Schema.Array(FoundJobSchema),
  /** How many new jobs the words leave out. */
  left: Schema.Int,
  /** How many of its new jobs the list of Find jobs has not. */
  waiting: Schema.Int,
});
export type FollowedEmployer = typeof FollowedEmployerSchema.Type;
export const parseFollowed = Schema.decodeUnknownSync(Schema.Array(FollowedEmployerSchema));

/** The person's words, without the spaces around them. */
const Words = Schema.Trim.check(Schema.isMaxLength(WORDS_MAX));

export const FollowSchema = Schema.Struct({
  address: Schema.String.check(Schema.isMaxLength(ADDRESS_MAX)),
  words: Words,
});
export type Follow = typeof FollowSchema.Type;

export const ChangeWordsSchema = Schema.Struct({ employer: EmployerIdSchema, words: Words });
export type ChangeWords = typeof ChangeWordsSchema.Type;

/** Whether an application's employer is on no system the scout reads, can be followed, or is. */
export const FollowStateSchema = Schema.Literals(["none", "open", "followed"]);
export type FollowState = typeof FollowStateSchema.Type;
export const parseFollowState = Schema.decodeUnknownSync(FollowStateSchema);

/** A job of a list whose employer the person follows with one press. */
export const FollowJobSchema = Schema.Struct({ search: SearchIdSchema, job: RowId });
export type FollowJob = typeof FollowJobSchema.Type;
/** The employer followed just now, or null for one that was followed already. */
export const parseJustFollowed = Schema.decodeUnknownSync(Schema.NullOr(EmployerIdSchema));

/** What Start did: an application, or nothing for a job that left the list in the meantime. */
const StartFoundResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("started"), application: ApplicationIdSchema }),
  Schema.Struct({ kind: Schema.Literal("gone") }),
]);
export type StartFoundResult = typeof StartFoundResultSchema.Type;
export const parseStartFound = Schema.decodeUnknownSync(StartFoundResultSchema);

export const SCOUT_CHANNELS = {
  list: "scout:list",
  follow: "scout:follow",
  followState: "scout:follow-state",
  followFrom: "scout:follow-from",
  followJob: "scout:follow-job",
  changeWords: "scout:words",
  stop: "scout:stop",
  start: "scout:start",
  dismiss: "scout:dismiss",
  changed: "scout:changed",
} as const;

/** The scout's part of what the preload script gives the page. */
export interface ScoutBridge {
  readonly listFollowed: () => Promise<readonly FollowedEmployer[]>;
  /** Follows the employer of a pasted job list, or gives false for an address of no such list. */
  readonly followEmployer: (follow: Follow) => Promise<boolean>;
  readonly followState: (application: string) => Promise<FollowState>;
  /** Follows the employer of an application. */
  readonly followFrom: (application: string) => Promise<void>;
  /** Follows the employer of a job of a list, and gives its id, or null if they did before. */
  readonly followJob: (job: FollowJob) => Promise<string | null>;
  readonly changeFollowedWords: (change: ChangeWords) => Promise<void>;
  readonly stopFollowing: (employer: string) => Promise<void>;
  /** Starts an application on a job the scout found. */
  readonly startFoundJob: (job: string) => Promise<StartFoundResult>;
  readonly dismissFoundJob: (job: string) => Promise<void>;
  /** Calls `listener` when the followed employers or their jobs change. */
  readonly onFollowedChanged: (listener: () => void) => () => void;
}
