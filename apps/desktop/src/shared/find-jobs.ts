// Finding jobs on a page the person opened, as the page sees it (ARCHITECTURE §6.6).
import { Fact, Filter, Holds, Verdict, Wish, WISHES_MAX } from "@applycalm/core/job-groups";
import { Line, LookStage, PageTrouble } from "@applycalm/core/look-kinds";
import { ListGoesOn } from "@applycalm/core/look-more";
import { CHOSEN_MAX } from "@applycalm/core/phone-link/find-jobs";
import { Schema } from "effect";
import { StatusSchema } from "./applications.ts";
import { RefusedReasonSchema } from "./import.ts";
import { ApplicationIdSchema } from "./job.ts";
import { EMPLOYERS_MAX, EmployerIdSchema, FollowStateSchema } from "./scout.ts";
import { LookNowSchema, SearchIdSchema, SearchNameSchema } from "./searches.ts";
import { ShownAgentSchema } from "./shown-agent.ts";

export { CHOSEN_MAX };
export const WISH_MAX = 200;
export { WISHES_MAX } from "@applycalm/core/job-groups";
export const LABEL_MAX = 60;
/** More pages than any search has. */
const PAGES_AGAIN_MAX = 1000;

const RowId = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));
/** A page a web search listed for a search. */
export const PageRowIdSchema = Schema.Struct({ search: SearchIdSchema, page: RowId });
export type PageRowId = typeof PageRowIdSchema.Type;
/** A job of a list, or null for the page the list was read from. */
export const JobRowIdSchema = Schema.Struct({
  search: SearchIdSchema,
  job: Schema.NullOr(RowId),
  /** Another site the job is on, or null for the first one. */
  place: Schema.NullOr(RowId),
});
export type JobRowId = typeof JobRowIdSchema.Type;
/** The person says no to a job of a list, or takes that back. */
export const SayNoSchema = Schema.Struct({
  search: SearchIdSchema,
  job: RowId,
  no: Schema.Boolean,
});
export type SayNo = typeof SayNoSchema.Type;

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
  /** The status that has. */
  came: Schema.NullOr(StatusSchema),
  /** Whether the person said no to it. */
  no: Schema.Boolean,
  /** Whether it is new since they saw the list before its last look. */
  fresh: Schema.Boolean,
  /** Whether its employer has a public list ApplyCalm can follow, or is followed. */
  employer: FollowStateSchema,
  /** The sites it is on, each once, the first one with no id. */
  sites: Schema.Array(Schema.Struct({ place: Schema.NullOr(RowId), site: Schema.String })),
});
export type FoundJob = typeof FoundJobSchema.Type;

const ListedPageSchema = Schema.Struct({
  id: RowId,
  title: Schema.String,
  /** The site of its address, as ApplyCalm reads it there. */
  site: Schema.String,
  /** The AI's line on why it fits, or empty. */
  why: Schema.String,
  /** How many jobs it gave when it was read last, or null before that. */
  jobs: Schema.NullOr(Schema.Int),
  /** Whether it is the page the look read last, or reads now. */
  last: Schema.Boolean,
  /** Whether it asked for a password when it was to be read. */
  signIn: Schema.Boolean,
  /** Whether the person opened it by themselves, and no web search listed it. */
  own: Schema.Boolean,
  /** Why it was not read when it was last to be looked at again. */
  trouble: Schema.NullOr(PageTrouble),
  /** How its last reading ended, or null where that did not come to an end. */
  goesOn: Schema.NullOr(ListGoesOn),
  /** Whether the search's last look again came to it. */
  inLook: Schema.Boolean,
});
export type ListedPage = typeof ListedPageSchema.Type;

/**
 * Why a look gave less than the person asked for: the page had no list or no job the list had not,
 * the AI gave no answer, the profile is empty, or why the AI would not run. Of a web search: no page
 * fits, the search listed nothing, this AI can't search, its search is blocked by a saved key, or
 * there is no internet.
 */
export const LookProblemSchema = Schema.Union([
  Schema.Literals(["noList", "nothingNew", "noAnswer", "noProfile"]),
  Schema.Literals(["noPages", "noResults", "noSearch", "searchKey", "offline"]),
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
  /** When its last step began: the read of a page, or a web search. */
  lookedAt: Schema.NullOr(Schema.String),
  endedAt: Schema.NullOr(Schema.String),
  total: Schema.NullOr(Schema.Int),
  unlinked: Schema.Int,
  /** How many new jobs the pages of the last read gave, or new pages the last web search. */
  found: Schema.Int,
  /** How many pages of the list that read took, and what stands after them, once it is known. */
  pagesRead: Schema.Int,
  goesOn: Schema.NullOr(ListGoesOn),
  /** How many jobs of the page read last are in the list, and how many like them are not yet. */
  onPage: Schema.Int,
  leftOnPage: Schema.Int,
  /** Whether its last step was a web search for pages, so its stage and problem are that search's. */
  searched: Schema.Boolean,
  /** Which page of how many its last look again came to, or null where its last look was none. */
  againAt: Schema.NullOr(Schema.Int),
  againOf: Schema.NullOr(Schema.Int),
  /** Whether its pages were found with other words than the person looks for now. */
  otherWords: Schema.Boolean,
  /** Whether it takes the new jobs of the employers the person follows. */
  follows: Schema.Boolean,
  pages: Schema.Array(ListedPageSchema),
  jobs: Schema.Array(FoundJobSchema),
});
export type Look = typeof LookSchema.Type;
/** Whether the AI is at work on a look: it searches the web, reads a page or compares jobs. */
export const lookWorks = ({ stage }: Pick<Look, "stage">): boolean =>
  stage === "searching" || stage === "reading" || stage === "judging";
/** Whether two addresses are of one page. A site may note the job looked at in the rest of it. */
export const onePage = (address: string, other: string): boolean => {
  const [one, two] = [new URL(address), new URL(other)];
  return one.host === two.host && one.pathname === two.pathname;
};
/** A look, or null for a job search that has none or is gone. */
export const parseLook = Schema.decodeUnknownSync(Schema.NullOr(LookSchema));

const ListedLookSchema = Schema.Struct({
  id: SearchIdSchema,
  name: Schema.String,
  now: LookNowSchema,
  /** Whether its last reading stopped before the end of a list. */
  early: Schema.Boolean,
  site: Schema.NullOr(Schema.String),
  lookedAt: Schema.NullOr(Schema.String),
  jobs: Schema.Int,
  /** How many jobs came since the person had its list in view. */
  fresh: Schema.Int,
  /** How many of its pages can be looked at again, and how many its last look could not read. */
  read: Schema.Int,
  missed: Schema.Int,
  pages: Schema.Int,
  /** Whether it takes the new jobs of the employers the person follows. */
  follows: Schema.Boolean,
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

/** The person has the web searched for pages with such jobs. */
export const SearchWebSchema = Schema.Struct({
  /** The search to look for once more, or null for a new one. */
  search: Schema.NullOr(SearchIdSchema),
  /** What to look for now, or none to leave it as it stands. */
  wishes: Wishes,
  /** The AI the page named, which gets the words. */
  to: ShownAgentSchema,
});
export type SearchWeb = typeof SearchWebSchema.Type;

export const SiteHostSchema = Schema.String.check(Schema.isPattern(/^[^\s/]{1,255}$/));
export const parseSites = Schema.decodeUnknownSync(Schema.Array(Schema.String));

/** The person pressed Find jobs here, or Read its jobs on a page the web search listed. */
export const LookHereSchema = Schema.Struct({
  /** The search whose list the page shows, or null for a new one. */
  search: Schema.NullOr(SearchIdSchema),
  /** The listed page to open first, or null for the page on show. */
  page: Schema.NullOr(RowId),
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
  /** Whether every page the search was read from is looked at again, `page` first if it names one. */
  again: Schema.Boolean,
  /** The pages of that whose site's card the person said no to just now. */
  skip: Schema.Array(RowId).check(Schema.isMaxLength(PAGES_AGAIN_MAX)),
  /**
   * The followed employers whose new jobs are compared, in the one list for them or with the pages
   * of that list, the AI the person was told they go to, and what a new list is called.
   */
  followed: Schema.optionalKey(
    Schema.Struct({
      employers: Schema.Array(EmployerIdSchema).check(
        Schema.isMinLength(1),
        Schema.isMaxLength(EMPLOYERS_MAX),
      ),
      to: ShownAgentSchema,
      name: SearchNameSchema,
    }),
  ),
}).check(
  // A listed page is one of a search, and so is what is looked at again.
  Schema.makeFilter(({ search, page, again }) => (page === null && !again) || search !== null),
);
export type LookHere = typeof LookHereSchema.Type;

/**
 * Why a page is not read, or for `noWords`, why the web is not searched. `otherPage`: it is not the
 * one whose next jobs the person asked for. `away`: they went to another while it opened or was read.
 * `cancelled`: they stopped that. `agentChanged`: the words would go to another AI than the page named.
 * `nothingNew`: no followed employer has a new job by now. `keptOff`: an organisation keeps the AI off
 * the page's site (managed-policy.ts).
 */
const Refused = Schema.Literals([
  "noPage",
  "otherPage",
  "private",
  "keptOff",
  "signIn",
  "agentAtWork",
  "unreadable",
  "noTab",
  "notOpened",
  "away",
  "cancelled",
  "noWords",
  "agentChanged",
  "nothingNew",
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
    /** The listed page that is, or null for one the person opened. */
    page: Schema.NullOr(RowId),
  }),
  Schema.Struct({ kind: Schema.Literal("refused"), why: Refused }),
  /** Another list is still being read. */
  Schema.Struct({ kind: Schema.Literal("busy"), search: SearchIdSchema }),
]);
export type LookStarted = typeof LookStartedSchema.Type;
export const parseLookStarted = Schema.decodeUnknownSync(LookStartedSchema);

const PageShownSchema = Schema.Literals(["opened", "noTab", "notOpened", "away"]);
export type PageShown = typeof PageShownSchema.Type;
export const parsePageShown = Schema.decodeUnknownSync(PageShownSchema);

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
  /** A CV they chose is gone, so no more than `count` were started. */
  Schema.Struct({ kind: Schema.Literal("cvGone"), count: Schema.Int }),
  /** One failed after `count` others were started. */
  Schema.Struct({ kind: Schema.Literal("failed"), count: Schema.Int }),
]);
export type ChosenStarted = typeof ChosenStartedSchema.Type;
export const parseChosenStarted = Schema.decodeUnknownSync(ChosenStartedSchema);

export const FIND_CHANNELS = {
  list: "find:list",
  get: "find:get",
  add: "find:add",
  search: "find:search",
  here: "find:here",
  openPage: "find:open-page",
  holdsPage: "find:holds-page",
  judge: "find:judge",
  confirm: "find:confirm",
  stop: "find:stop",
  setWish: "find:wish",
  addWish: "find:add-wish",
  setFilter: "find:filter",
  open: "find:open",
  sayNo: "find:no",
  dropPage: "find:drop-page",
  seen: "find:seen",
  start: "find:start",
  sites: "find:sites",
  forgetSite: "find:forget-site",
  changed: "find:changed",
  show: "find:show",
} as const;

/** A list the person has in view: the search, and when the look that left it so ended. */
export const SeenLookSchema = Schema.Struct({ search: SearchIdSchema, ended: Schema.String });
export type SeenLook = typeof SeenLookSchema.Type;

/** The part of what the preload script gives the page that finds jobs. */
export interface FindBridge {
  readonly listLooks: () => Promise<readonly ListedLook[]>;
  readonly getLook: (search: string) => Promise<Look | null>;
  /** Saves a search with what the person looks for, before any page is read, and gives its id. */
  readonly addLook: (look: NewLook) => Promise<string>;
  /** Has the AI search the web for pages with what the person looks for. */
  readonly searchWeb: (ask: SearchWeb) => Promise<LookStarted>;
  /** Opens a page that search listed in the browser, and reads nothing. Gives why it did not. */
  readonly openLookPage: (page: PageRowId) => Promise<PageShown>;
  /** Whether a listed page whose site's card waits for a yes is still the page on show. */
  readonly holdsLookPage: (page: PageRowId) => Promise<boolean>;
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
  readonly sayNo: (no: SayNo) => Promise<void>;
  /** Takes a page off a search, which keeps the jobs it gave. */
  readonly dropLookPage: (page: PageRowId) => Promise<void>;
  /** The person has that list of a search in view, so none of its jobs waits for them any more. */
  readonly seeLook: (seen: SeenLook) => Promise<void>;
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
