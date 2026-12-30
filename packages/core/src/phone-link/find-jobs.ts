// The person's searches for jobs as a phone lists and opens them, and the one yes that starts some of
// their jobs (ARCHITECTURE §8). It is apart from the desktop's own view, so that one can change
// without breaking a phone. The words of a posting stay on the computer.
import { Schema } from "effect";
import { Application } from "./fields.ts";

/** The most jobs one yes starts, at the computer and from a phone. */
export const CHOSEN_MAX = 10;

/** The most jobs of one search a phone gets. `counts` says how many there are. */
export const JOBS_ON_PHONE = 300;

const RowId = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

/** What a look does now or how its last work ended, as `LookNowSchema` has it for the page. */
const Now = Schema.Literals([
  "searching",
  "reading",
  "comparing",
  "found",
  "compared",
  "none",
  "pages",
  "noPages",
  "asks",
  "cut",
  "ended",
]);

export type LookNow = typeof Now.Type;

const head = {
  id: RowId,
  name: Schema.String,
  now: Now,
  /** The site of the page read last. */
  site: Schema.NullOr(Schema.String),
  lookedAt: Schema.NullOr(Schema.String),
};

/** Every search with a look, the one that looked last first. */
export const PhoneLooks = Schema.Struct({
  looks: Schema.Array(
    Schema.Struct({
      ...head,
      jobs: Schema.Int,
      /** How many jobs came since the person had its list in view, here or on the computer. */
      fresh: Schema.Int,
      /** How many of its pages were read, were not when they were to be, and were found alone. */
      read: Schema.Int,
      missed: Schema.Int,
      pages: Schema.Int,
      /** Its last reading stopped before the end of a list. */
      early: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
});
export type PhoneLooks = typeof PhoneLooks.Type;

/** Why a job is left out, and the wish or the thing that is about. */
export const WhyOut = Schema.Struct({
  kind: Schema.Literals(["saidNo", "unfit", "against", "requires", "mentions", "silent"]),
  what: Schema.String,
});
export type WhyOut = typeof WhyOut.Type;

const Job = Schema.Struct({
  id: RowId,
  title: Schema.String,
  /** Each of these is empty where the list does not say it. */
  company: Schema.String,
  place: Schema.String,
  pay: Schema.String,
  /** `open` is one nobody compared with the profile yet. */
  group: Schema.Literals(["good", "look", "open", "out"]),
  /** Why it is left out. */
  why: Schema.optionalKey(WhyOut),
  /** The wishes its posting says nothing about. */
  missing: Schema.Array(Schema.String),
  /** What fits and what is missing, in a line each. */
  fits: Schema.NullOr(Schema.String),
  gap: Schema.NullOr(Schema.String),
  /** The CV that fits it best. */
  cv: Schema.NullOr(RowId),
  /** The application that stands on it already, with its status. */
  application: Schema.NullOr(Application),
  came: Schema.NullOr(
    Schema.Literals([
      "inbox",
      "inProgress",
      "needsYou",
      "ready",
      "applied",
      "interview",
      "offer",
      "archived",
    ]),
  ),
  /** The person said no to it. */
  no: Schema.Boolean,
  /** It is new since they saw the list before its last look. */
  fresh: Schema.Boolean,
  /** Where the job is, once for each site. */
  sites: Schema.Array(Schema.Struct({ site: Schema.String, address: Schema.String })),
});

/** Who gets what an application of the search tells its agent. A phone that can't name one asks for
 * an update, so it never names another. */
const Agent = Schema.Struct({
  provider: Schema.Literals(["codex", "claude", "antigravity", "opencode", "grok", "kiro", "pi"]),
  model: Schema.NullOr(Schema.String),
  account: Schema.optionalKey(Schema.String),
});
export type PhoneAgent = typeof Agent.Type;

/** One search with its jobs, or null when it is not there any more. */
export const PhoneLook = Schema.NullOr(
  Schema.Struct({
    ...head,
    /** The computer opens the first page to look at again now. */
    opening: Schema.optionalKey(Schema.Literal(true)),
    /** Its last work was a web search for pages, which Look again does not do over. */
    searched: Schema.optionalKey(Schema.Literal(true)),
    /** When its last work ended, or null while it is at work. Having the list in view names it. */
    endedAt: Schema.NullOr(Schema.String),
    /** Which page of how many the last look again came to. */
    at: Schema.NullOr(Schema.Int),
    of: Schema.NullOr(Schema.Int),
    /** How many new jobs its last reading gave, by now while it reads. */
    found: Schema.Int,
    /** Why it gave less than asked, in the computer's own word for it, and when a limit resets. */
    problem: Schema.NullOr(Schema.String),
    resetsAt: Schema.NullOr(Schema.String),
    /** Why the last Look again of a phone read nothing. */
    refused: Schema.optionalKey(Schema.String),
    /** How the reading of the last list ended, once it did. */
    goesOn: Schema.NullOr(Schema.String),
    /** What came of its last look again, with no other work since. */
    round: Schema.optionalKey(
      Schema.Struct({
        read: Schema.Int,
        /** How many pages it did not come to the end of its work on. */
        remaining: Schema.Int,
        /** Each page it read came to jobs from before, or to its end. */
        whole: Schema.Boolean,
      }),
    ),
    /** Whether one of its pages was read, so it can be looked at again. */
    again: Schema.Boolean,
    /** The pages that wait for the person, each with why. */
    missed: Schema.Array(
      Schema.Struct({
        id: RowId,
        title: Schema.String,
        site: Schema.String,
        why: Schema.Literals([
          "signIn",
          "notOpened",
          "noTab",
          "unreadable",
          "private",
          "noList",
          "needsYes",
          "keptOff",
        ]),
      }),
    ),
    /** What the list is sorted by now. */
    filters: Schema.Array(
      Schema.Union([
        Schema.Struct({ wish: Schema.String }),
        Schema.Struct({ label: Schema.String, keep: Schema.Literals(["out", "plus", "only"]) }),
      ]),
    ),
    /** How many jobs there are of each group. */
    counts: Schema.Struct({
      good: Schema.Int,
      look: Schema.Int,
      open: Schema.Int,
      out: Schema.Int,
    }),
    /** At most `JOBS_ON_PHONE`, group by group, the new ones of each first. */
    jobs: Schema.Array(Job),
    /** The agent its applications start with, or null while its account is gone. */
    agent: Schema.NullOr(Agent),
  }),
);
export type PhoneLook = NonNullable<typeof PhoneLook.Type>;
export type PhoneFound = PhoneLook["jobs"][number];

/** What the press on Look again came to. How it goes on is in the search itself. */
export const LookAsked = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("looking") }),
  /** The computer is at work on this search or another one. */
  Schema.Struct({ kind: Schema.Literal("busy"), search: RowId }),
  Schema.Struct({ kind: Schema.Literal("gone") }),
]);
export type LookAsked = typeof LookAsked.Type;

/** What the one yes came to. A failure midway, which the desktop's own page counts, is an error here. */
export const ChosenStarted = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("started"), count: Schema.Int }),
  /** They would go to another AI than the yes named, so no more than `count` started. */
  Schema.Struct({ kind: Schema.Literal("agentChanged"), count: Schema.Int }),
  /** A CV they chose is gone, so no more than `count` started. */
  Schema.Struct({
    kind: Schema.Literal("cvGone"),
    /** Left out by a computer whose build is older, which had looked before it started any. */
    count: Schema.optionalKey(Schema.Int),
  }),
]);
export type ChosenStarted = typeof ChosenStarted.Type;

/** The searches with jobs the person has not seen, and a number that is another one each time
 * something of a search changes. */
export const NewJobs = Schema.Struct({
  at: Schema.Int,
  fresh: Schema.Array(
    Schema.Struct({
      search: RowId,
      name: Schema.String,
      count: Schema.Int,
      lookedAt: Schema.NullOr(Schema.String),
    }),
  ),
});
