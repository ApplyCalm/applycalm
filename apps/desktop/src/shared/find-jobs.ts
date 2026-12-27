// Finding jobs on a page the person opened, as the page sees it (ARCHITECTURE §6.6).
import { Fact, Filter, Holds, Verdict, Wish } from "@applycalm/core/job-groups";
import { Line, LookStage } from "@applycalm/core/job-looks";
import { Schema } from "effect";
import { RefusedReasonSchema } from "./import.ts";
import { ApplicationIdSchema } from "./job.ts";
import { LookNowSchema, SearchIdSchema } from "./searches.ts";
import { ShownAgentSchema } from "./shown-agent.ts";

/** The most jobs one yes starts. */
export const CHOSEN_MAX = 10;
export const WISH_MAX = 200;
export const WISHES_MAX = 12;
export const LABEL_MAX = 60;

const RowId = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));
/** A job of a list, or null for the page the list was read from. */
export const JobRowIdSchema = Schema.Struct({ search: SearchIdSchema, job: Schema.NullOr(RowId) });
export type JobRowId = typeof JobRowIdSchema.Type;

const FoundJobSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  company: Schema.String,
  place: Schema.String,
  pay: Schema.String,
  wishes: Schema.Record(Schema.String, Holds),
  facts: Schema.Array(Fact),
  verdict: Schema.NullOr(Verdict),
  fits: Schema.NullOr(Line),
  gap: Schema.NullOr(Line),
  /** The CV that fits it best, or null before anyone said. */
  cv: Schema.NullOr(RowId),
  /** The application that stands on this job already. */
  application: Schema.NullOr(ApplicationIdSchema),
});
export type FoundJob = typeof FoundJobSchema.Type;

/**
 * Why a look gave less than the person asked for: the page had no list or no job the list had not,
 * the AI gave no answer, the profile is empty, or why the AI would not run.
 */
export const LookProblemSchema = Schema.Union([
  Schema.Literals(["noList", "nothingNew", "noAnswer", "noProfile"]),
  RefusedReasonSchema,
]);
export type LookProblem = typeof LookProblemSchema.Type;

const LookSchema = Schema.Struct({
  id: SearchIdSchema,
  name: Schema.String,
  wishes: Schema.Array(Wish),
  filters: Schema.Array(Filter),
  stage: LookStage,
  problem: Schema.NullOr(LookProblemSchema),
  /** When the usage limit it ended at resets, where the tool said. */
  resetsAt: Schema.NullOr(Schema.String),
  /** The provider the person has to say yes to before the look goes on. */
  provider: Schema.NullOr(
    Schema.Struct({
      /** Its address as they read it, or each it could be on a line of its own. */
      places: Schema.String,
      /** Whether its exact address is unknown, so the question comes every time. */
      eachTime: Schema.Boolean,
    }),
  ),
  /** The address of the page read last, and its site. */
  page: Schema.NullOr(Schema.String),
  site: Schema.NullOr(Schema.String),
  /** Whether some of its jobs are on another site than that. */
  elsewhere: Schema.Boolean,
  lookedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  total: Schema.NullOr(Schema.Int),
  unlinked: Schema.Int,
  /** How many jobs of the page read last are in the list, and how many like them are not yet. */
  onPage: Schema.Int,
  leftOnPage: Schema.Int,
  jobs: Schema.Array(FoundJobSchema),
});
export type Look = typeof LookSchema.Type;
/** A look, or null for a job search that has none or is gone. */
export const parseLook = Schema.decodeUnknownSync(Schema.NullOr(LookSchema));

const ListedLookSchema = Schema.Struct({
  id: SearchIdSchema,
  name: Schema.String,
  now: LookNowSchema,
  site: Schema.NullOr(Schema.String),
  lookedAt: Schema.NullOr(Schema.String),
  jobs: Schema.Int,
});
export type ListedLook = typeof ListedLookSchema.Type;
export const parseLooks = Schema.decodeUnknownSync(Schema.Array(ListedLookSchema));

const WishText = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(WISH_MAX),
  Schema.isPattern(/^[^\r\n]*$/),
);
const Wishes = Schema.Array(WishText).check(Schema.isMaxLength(WISHES_MAX));

export const NewLookSchema = Schema.Struct({ wishes: Wishes.check(Schema.isMinLength(1)) });
export type NewLook = typeof NewLookSchema.Type;

export const SiteHostSchema = Schema.String.check(Schema.isPattern(/^[^\s/]{1,255}$/));
export const parseSites = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** The person pressed Find jobs here. */
export const LookHereSchema = Schema.Struct({
  /** The search whose list the page shows, or null for a new one. */
  search: Schema.NullOr(SearchIdSchema),
  /** What a new search starts with. */
  wishes: Wishes,
  /** The site whose card the person said yes to just now, and the AI that card named. */
  agreed: Schema.NullOr(
    Schema.Struct({
      site: SiteHostSchema,
      to: ShownAgentSchema,
    }),
  ),
  /** Whether they asked for the next jobs of the page the search was read from. */
  more: Schema.Boolean,
});
export type LookHere = typeof LookHereSchema.Type;

/** Why a page is not read. `otherPage`: it is not the one whose next jobs the person asked for. */
const Refused = Schema.Literals([
  "noPage",
  "otherPage",
  "private",
  "signIn",
  "agentAtWork",
  "unreadable",
]);
export type LookRefused = typeof Refused.Type;

const LookStartedSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("looking"), search: SearchIdSchema }),
  /** The person has not said yes to lists on this site yet. */
  Schema.Struct({
    kind: Schema.Literal("ask"),
    site: Schema.String,
    /** The page on show, in its own words. */
    title: Schema.String,
    address: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("refused"), why: Refused }),
  /** Another list is still being read. */
  Schema.Struct({ kind: Schema.Literal("busy"), search: SearchIdSchema }),
]);
export type LookStarted = typeof LookStartedSchema.Type;
export const parseLookStarted = Schema.decodeUnknownSync(LookStartedSchema);

export const SetWishSchema = Schema.Struct({
  search: SearchIdSchema,
  text: Schema.String.check(Schema.isMaxLength(WISH_MAX)),
  on: Schema.Boolean,
});
export type SetWish = typeof SetWishSchema.Type;

/** One more thing the person looks for in a list read before. */
export const AddWishSchema = Schema.Struct({ search: SearchIdSchema, text: WishText });
export type AddWish = typeof AddWishSchema.Type;

export const SetFilterSchema = Schema.Struct({
  search: SearchIdSchema,
  label: Schema.String.check(Schema.isMaxLength(LABEL_MAX)),
  keep: Schema.Literals(["out", "plus", "only", "show"]),
});
export type SetFilter = typeof SetFilterSchema.Type;

export const StartChosenSchema = Schema.Struct({
  search: SearchIdSchema,
  /** Each job with the CV it goes with. */
  jobs: Schema.Array(Schema.Struct({ job: RowId, cv: RowId })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(CHOSEN_MAX),
    Schema.makeFilter((jobs) => new Set(jobs.map(({ job }) => job)).size === jobs.length),
  ),
  /** Whether the agent proposes changes to the CV for each job, or it goes as it is. */
  adjust: Schema.Boolean,
  /** Whether each goes on by itself once a usage limit it ended at resets. */
  goOn: Schema.Boolean,
  /** The AI the person was told these go to. */
  to: ShownAgentSchema,
});
export type StartChosen = typeof StartChosenSchema.Type;
const ChosenStartedSchema = Schema.Union([
  /** How many applications the yes made. A job with one of its own by then made none. */
  Schema.Struct({ kind: Schema.Literal("started"), count: Schema.Int }),
  /** They would go to another AI than the yes named, so no more than `count` were started. */
  Schema.Struct({ kind: Schema.Literal("agentChanged"), count: Schema.Int }),
  /** A CV they chose is gone, so none was started. */
  Schema.Struct({ kind: Schema.Literal("cvGone") }),
]);
export type ChosenStarted = typeof ChosenStartedSchema.Type;
export const parseChosenStarted = Schema.decodeUnknownSync(ChosenStartedSchema);

export const FIND_CHANNELS = {
  list: "find:list",
  get: "find:get",
  add: "find:add",
  here: "find:here",
  judge: "find:judge",
  confirm: "find:confirm",
  stop: "find:stop",
  setWish: "find:wish",
  addWish: "find:add-wish",
  setFilter: "find:filter",
  open: "find:open",
  start: "find:start",
  sites: "find:sites",
  forgetSite: "find:forget-site",
  changed: "find:changed",
  show: "find:show",
} as const;

/** The part of what the preload script gives the page that finds jobs. */
export interface FindBridge {
  readonly listLooks: () => Promise<readonly ListedLook[]>;
  readonly getLook: (search: string) => Promise<Look | null>;
  /** Saves a search with what the person looks for, before any page is read, and gives its id. */
  readonly addLook: (look: NewLook) => Promise<string>;
  /** Reads the page the person has open, once they said yes for its site. */
  readonly lookHere: (ask: LookHere) => Promise<LookStarted>;
  /** Compares the jobs nobody judged yet with the profile. */
  readonly judgeLook: (search: string) => Promise<LookStarted>;
  /** The person says yes to the provider a look asked about, and it goes on. */
  readonly confirmLook: (search: string) => Promise<LookStarted>;
  readonly stopLook: (search: string) => Promise<void>;
  readonly setLookWish: (set: SetWish) => Promise<void>;
  /** Adds something to look for, and compares every job of the list again. */
  readonly addLookWish: (add: AddWish) => Promise<LookStarted>;
  readonly setLookFilter: (set: SetFilter) => Promise<void>;
  /** Opens a job's own page or the list's in the browser, or gives false when it did not open. */
  readonly openLookJob: (job: JobRowId) => Promise<boolean>;
  readonly startChosen: (chosen: StartChosen) => Promise<ChosenStarted>;
  /** The sites whose lists of jobs the person let the AI read. */
  readonly listSites: () => Promise<readonly string[]>;
  /** Takes that yes back, so the site's card comes again. */
  readonly forgetSite: (site: string) => Promise<void>;
  /** Calls `listener` when a look or its jobs change. */
  readonly onLooksChanged: (listener: () => void) => () => void;
  /** Calls `listener` with the search whose notification the person pressed. */
  readonly onShowLook: (listener: (search: string) => void) => () => void;
}
