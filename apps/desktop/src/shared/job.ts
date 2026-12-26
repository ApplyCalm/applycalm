// The run a job link starts, as the page shows it, and what the page sends about it (ARCHITECTURE
// §5). The main process checks each input with these schemas (rule 26), and the preload each answer.
import { LanguageCode } from "@applycalm/core/languages";
import { CallCame, CallDid } from "@applycalm/core/run-calls";
import { RunEndReason } from "@applycalm/core/run-events";
import { Schema } from "effect";
import { ListedApplicationSchema } from "./applications.ts";
import { CvIdSchema, OwnFileSchema } from "./cvs.ts";
import type { HelperCalls } from "./helper-calls.ts";
import { HelperSchema } from "./helpers.ts";
import { ApprovalEventSchema, askFields } from "./approvals.ts";
import { DownloadEventSchema } from "./download-event.ts";
import { FamilySchema, TwoModelsOfferSchema } from "./forks.ts";
import { FormEventSchema } from "./sent-form.ts";
import { RunEndSchema } from "./run-end.ts";
import { clearFields, MessageNames, ShownFilesSchema, ShownMessageSchema } from "./job-message.ts";
import { LookedAtSchema } from "./looked-at.ts";
import { SENT_MAX } from "./sent-job.ts";
import { AgentSchema, CliModelId, CliProviderSchema, OpenCodeModelId } from "./settings.ts";
import { TailoredCvSchema } from "./tailored-cv.ts";

/** What the person sent from the box of a new application: a job link, or a company and role. */
export const SentLinkSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(SENT_MAX),
);

/** An application, by the id the Applications page knows it by. */
export const ApplicationIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

/** What the page calls to stop work on an application. */
export interface JobStops extends HelperCalls {
  /** A Stop from the workspace names the turn. A pending send can be cancelled before it starts. */
  readonly stopJob: (application: string, turnId?: number, force?: true) => Promise<void>;
  /** A late press must leave a later fill alone, even on the same job. */
  readonly takeControl: (application: string, turnId: number) => Promise<void>;
}

export const FillTurnSchema = Schema.Struct({
  application: ApplicationIdSchema,
  turnId: Schema.Int,
});

// During a handoff the person has the tab, but the turn can still be working.
const BrowserActivitySchema = Schema.Union([
  // "waiting" is a turn that reads and has asked the person for a yes. A fill says so with `waits`.
  Schema.Literals(["idle", "reading", "waiting", "person"]),
  Schema.Struct({ ...FillTurnSchema.fields, waits: Schema.optionalKey(Schema.Literal(true)) }),
]);
export type BrowserActivity = typeof BrowserActivitySchema.Type;
export const parseBrowserActivity = Schema.decodeUnknownSync(BrowserActivitySchema);

export const RetrySchema = Schema.Struct({
  application: ApplicationIdSchema,
  searchModel: Schema.NullOr(Schema.Union([OpenCodeModelId, CliModelId])),
});

// Each UTF-16 unit of a listed address can expand to three percent-encoded UTF-8 bytes.
const ResultAddress = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(SENT_MAX * 9));

export const SearchLinkSchema = Schema.Struct({
  application: ApplicationIdSchema,
  link: ResultAddress,
});
export type SearchLink = typeof SearchLinkSchema.Type;

/** The person's answer on the site card, about the host and the ask the card showed. */
export const SiteAnswerSchema = Schema.Struct({
  application: ApplicationIdSchema,
  domain: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(253)),
  /** When the agent asked, as the run keeps it, so a late press answers no later ask. */
  asked: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(40)),
  confirmed: Schema.Boolean,
  /** The person takes back what they said of a government portal's card. */
  change: Schema.optionalKey(Schema.Literal(true)),
});
export type SiteAnswer = typeof SiteAnswerSchema.Type;

const answered = {
  application: ApplicationIdSchema,
  number: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  save: Schema.Boolean,
};

/** The longest answer the person may write on a question card. */
export const ANSWER_MAX = 4000;

export const WrittenAnswerSchema = Schema.Struct({
  ...answered,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(ANSWER_MAX)),
});

/**
 * The person's answer on question card `number`, and whether they asked to save it: their words, or
 * a Yes or No on a held question (Question 79).
 */
export const QuestionAnswerSchema = Schema.Union([
  WrittenAnswerSchema,
  Schema.Struct({ ...answered, choice: Schema.Literals(["yes", "no"]) }),
]);
export type QuestionAnswer = typeof QuestionAnswerSchema.Type;

/** The person's Send it on the line of a form the guard held (ARCHITECTURE §4.4). */
export const HeldSendSchema = Schema.Struct({
  application: ApplicationIdSchema,
  form: Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)),
});
export type HeldSend = typeof HeldSendSchema.Type;

/** The longest message the person may write to the agent. */
export const MESSAGE_MAX = 4000;

/** What the person wrote to the agent in an application's message box (PROGRESS, Questions 19). */
export const AgentMessageSchema = Schema.Struct({
  application: ApplicationIdSchema,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(MESSAGE_MAX)),
  /** Whether it goes into the turn at work, when that turn takes words. It is queued otherwise. */
  steer: Schema.optionalKey(Schema.Boolean),
  /** One that names anything waits for the next turn. */
  ...MessageNames,
});
export type AgentMessage = typeof AgentMessageSchema.Type;

/** The CV the person chose on the fit card, by its id, and the language to apply in. */
export const CvChoiceSchema = Schema.Struct({
  application: ApplicationIdSchema,
  cv: Schema.String.check(Schema.isPattern(/^\d{1,9}$/)),
  language: LanguageCode,
});
export type CvChoice = typeof CvChoiceSchema.Type;

export type Agent = typeof AgentSchema.Type;

/** The agent picked for an application or a job search, whose account may be gone since. */
export const PickedAgentSchema = Schema.Struct({
  ...AgentSchema.fields,
  removed: Schema.optionalKey(Schema.Literal(true)),
});
export type PickedAgent = typeof PickedAgentSchema.Type;

/** An agent with the name of its Codex account, or null where it has none. */
export const NamedAgentSchema = Schema.Struct({
  ...AgentSchema.fields,
  accountName: Schema.NullOr(Schema.String),
});
export type NamedAgent = typeof NamedAgentSchema.Type;

/** The part of an agent the person picked. */
export const agentParts = {
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  cli: Schema.optionalKey(CliProviderSchema),
  account: Schema.optionalKey(AgentSchema.fields.account),
  model: Schema.optionalKey(AgentSchema.fields.model),
  effort: Schema.optionalKey(AgentSchema.fields.effort),
  serviceTier: Schema.optionalKey(AgentSchema.fields.serviceTier),
};

/** The part of an application's agent the person picked in its message box. */
export const AgentPickSchema = Schema.Struct({ application: ApplicationIdSchema, ...agentParts });
export type AgentPick = typeof AgentPickSchema.Type;

/** The person's own file on the card of their CV's changes, with the CV it is of. */
export const CardFileSchema = Schema.Struct({ ...OwnFileSchema.fields, cv: CvIdSchema });
export type CardFile = typeof CardFileSchema.Type;

export const CvRevision = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

export const CvApprovalSchema = Schema.Struct({
  application: ApplicationIdSchema,
  revision: CvRevision,
  kept: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))).check(
    Schema.isMaxLength(100),
  ),
  /** Sends the person's own file of the CV, which has none of the changes. */
  own: Schema.Boolean,
});
export type CvApproval = typeof CvApprovalSchema.Type;

export const StartResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("started"), application: ApplicationIdSchema }),
  Schema.Struct({ kind: Schema.Literal("notLink") }),
  /** Settings names another AI than the page showed. Nothing started. */
  Schema.Struct({ kind: Schema.Literal("agentChanged") }),
]);
export type StartJobResult = typeof StartResultSchema.Type;

/** What Save this job in the browser toolbar did: started a run, or did nothing. */
export const SaveTabJobResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("started"), application: ApplicationIdSchema }),
  Schema.Struct({ kind: Schema.Literal("none") }),
]);
export type SaveTabJobResult = typeof SaveTabJobResultSchema.Type;

/** Result of opening a drafted email in the user's mail app. */
export const OpenEmailResultSchema = Schema.Struct({ bodyCopied: Schema.Boolean });
export type OpenEmailResult = typeof OpenEmailResultSchema.Type;

const cites = { cites: Schema.Array(Schema.Int) };
/** A change to the chosen CV that a tailoring turn kept, as core keeps it. */
export const PatchSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("replace_summary"), text: Schema.String, ...cites }),
  Schema.Struct({
    kind: Schema.Literal("reorder_skills"),
    skills: Schema.Array(Schema.String),
    ...cites,
  }),
  Schema.Struct({
    kind: Schema.Literal("rewrite_bullet"),
    entry: Schema.Int,
    bullet: Schema.Int,
    text: Schema.String,
    ...cites,
  }),
  Schema.Struct({
    kind: Schema.Literal("add_bullet"),
    entry: Schema.Int,
    before: Schema.Int,
    text: Schema.String,
    ...cites,
  }),
  Schema.Struct({
    kind: Schema.Literal("remove_bullet"),
    entry: Schema.Int,
    bullet: Schema.Int,
    ...cites,
  }),
]);

/** Whether this build knows the end reason `reason`, which a newer build may not have given. */
export const knownEnd = Schema.is(RunEndReason);

const at = { at: Schema.String };
/** One event of a run's feed, as core keeps it. */
export const FeedEventSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("step"),
    step: Schema.Literals(["foundJob", "openedJob", "readJob", "foundApplyPage", "foundBoardForm"]),
    detail: Schema.optionalKey(Schema.String),
    links: Schema.optionalKey(Schema.Array(ResultAddress)),
    ...at,
  }),
  Schema.Struct({ kind: Schema.Literal("agent"), text: Schema.String, ...at }),
  Schema.Struct({ kind: Schema.Literal("ownSetup"), ...at }),
  /** The run a fork starts with, which no agent ran (forks.ts). */
  Schema.Struct({ kind: Schema.Literal("forked"), ...at }),
  /** The CV this run's turn worked on came from a copy, and the person gave it up (bring-back.ts). */
  Schema.Struct({ kind: Schema.Literal("cvGivenUp"), ...at }),
  Schema.Struct({
    kind: Schema.Literal("agentUsed"),
    pi: Schema.optionalKey(Schema.Literal(true)),
    openCode: Schema.optionalKey(Schema.Literal(true)),
    cli: Schema.optionalKey(CliProviderSchema),
    account: Schema.NullOr(Schema.String),
    accountName: Schema.NullOr(Schema.String),
    model: Schema.NullOr(Schema.String),
    effort: Schema.NullOr(Schema.String),
    serviceTier: Schema.NullOr(Schema.String),
    ...at,
  }),
  /** A call the agent made of a tool, and what came of it, which only the detailed view shows. */
  Schema.Struct({ kind: Schema.Literal("call"), did: CallDid, came: CallCame, ...at }),
  Schema.Struct({
    kind: Schema.Literal("site"),
    address: Schema.String,
    domain: Schema.String,
    /** The form is a job board's own. */
    board: Schema.optionalKey(Schema.Literal(true)),
    /** It looks like a government job portal, which the person fills by hand. */
    portal: Schema.optionalKey(Schema.Literal(true)),
    /** On a portal's card, the form is a job board's own if the site is no portal. */
    onBoard: Schema.optionalKey(Schema.Literal(true)),
    /** The address is a frame's inside the form's page, on another site. */
    framed: Schema.optionalKey(Schema.Literal(true)),
    /** The form is on Ashby, which saves each answer before Submit. */
    ashby: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  Schema.Struct({ kind: Schema.Literal("siteAnswer"), confirmed: Schema.Boolean, ...at }),
  Schema.Struct({
    kind: Schema.Literal("fit"),
    cv: Schema.Int,
    reasons: Schema.Array(Schema.String),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("cvChoice"),
    cv: Schema.Int,
    /** One press gave the CV to two models (core's run-events.ts). */
    two: Schema.optionalKey(Schema.Struct({ with: Schema.Int })),
    ...at,
  }),
  Schema.Struct({ kind: Schema.Literal("skip"), ...at }),
  Schema.Struct({ kind: Schema.Literal("noCv"), ...at }),
  Schema.Struct({
    kind: Schema.Literal("missingFiles"),
    files: Schema.Array(Schema.String),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("tailor"),
    cv: Schema.Int,
    patches: Schema.Array(PatchSchema),
    /** They came from a copy of the application, by its number (run-events.ts). */
    brought: Schema.optionalKey(Schema.Struct({ fork: Schema.Int })),
    ...at,
  }),
  /** The person sent comments on the changes, each about a line of the card (run-events.ts). */
  Schema.Struct({
    kind: Schema.Literal("tailorAsked"),
    comments: Schema.Array(Schema.Struct({ line: Schema.String, text: Schema.String })),
    dropped: Schema.Array(Schema.Int),
    offNow: Schema.optionalKey(Schema.Array(Schema.Int)),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("tailorApproved"),
    kept: Schema.Array(Schema.Int),
    file: Schema.String,
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("filled"),
    field: Schema.String,
    /** The named groups around the field, and how many fields of both came before it. */
    groups: Schema.optionalKey(Schema.Array(Schema.String)),
    nth: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
    from: Schema.Literals(["answered", "saved", "profile", "other"]),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("attached"),
    field: Schema.String,
    file: Schema.String,
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("handoff"),
    reason: Schema.Literals([
      "ready_to_submit",
      "captcha_or_verification",
      "login_required",
      "unknown_question",
      "sensitive_field",
      "button_needs_human",
      "site_not_confirmed",
    ]),
    message: Schema.String,
    /** The host the tab was on when a job link's turn gave it over. */
    site: Schema.optionalKey(Schema.String),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("question"),
    number: Schema.Int,
    question: Schema.String,
    draft: Schema.String,
    saveable: Schema.Boolean,
    /** A held question, which the person answers with Yes or No alone (Question 79). */
    yesNo: Schema.optionalKey(Schema.Literal(true)),
    /** The saved answer the draft translates, as the person saved it. */
    original: Schema.optionalKey(Schema.Struct({ text: Schema.String, language: Schema.String })),
    /** The form's own options for the field, which the person may pick one of. */
    options: Schema.optionalKey(Schema.Array(Schema.String)),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("answer"),
    number: Schema.Int,
    text: Schema.String,
    saved: Schema.Boolean,
    ...at,
  }),
  ApprovalEventSchema,
  LookedAtSchema,
  RunEndSchema,
  /** An end a newer build saved, for a reason this build doesn't know, as core reads it. */
  Schema.Struct({
    kind: Schema.Literal("ended"),
    reason: Schema.String,
    said: Schema.optionalKey(Schema.String),
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("provider"),
    provider: Schema.String,
    eachTime: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  DownloadEventSchema,
  FormEventSchema,
  Schema.Struct({
    kind: Schema.Literal("pack"),
    file: Schema.String,
    answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
    note: Schema.String,
    ...at,
  }),
  Schema.Struct({
    kind: Schema.Literal("emailDraft"),
    to: Schema.String,
    subject: Schema.String,
    body: Schema.String,
    file: Schema.String,
    ...at,
  }),
]);
export type FeedEvent = typeof FeedEventSchema.Type;

export const JobRunSchema = Schema.Struct({
  id: Schema.Int,
  state: Schema.Literals(["working", "ended", "failed"]),
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  events: Schema.Array(FeedEventSchema),
  /** How many events a newer build saved in the run that this build can't show, where it saved any. */
  hidden: Schema.optionalKey(Schema.Int),
});
export type JobRun = typeof JobRunSchema.Type;

/** Tab control must remain available even when the saved application cannot be read. */
const JobActivitySchema = Schema.Struct({
  /** A pending Stop must follow the same turn across a reload, even without a saved feed. */
  turnId: Schema.optionalKey(Schema.Int),
  working: Schema.Boolean,
  /** Whether the turn at work drives the tab, as a fill turn does (ARCHITECTURE §4.3). */
  drives: Schema.Boolean,
  /** Whether the tab that turn drives is the person's now, though the turn still works. */
  personsTab: Schema.Boolean,
  /** Whether that turn takes the person's words while it works (docs/T3_FEATURES.md §3). */
  takesWords: Schema.optionalKey(Schema.Boolean),
  /** The numbers of the messages on their way into it, which its agent has not shown it has. */
  steering: Schema.optionalKey(Schema.Array(Schema.Int)),
  /** Whether that turn was stopped and still ends, so its line says so. */
  stopping: Schema.optionalKey(Schema.Literal(true)),
  /** Whether that turn has not answered its stop, so the page offers Force stop. */
  ignoresStop: Schema.optionalKey(Schema.Literal(true)),
});
export type JobActivity = typeof JobActivitySchema.Type;
export const parseJobActivity = Schema.decodeUnknownSync(JobActivitySchema);

/** An application and its runs, the first first, and whether a turn is at work now. */
export const JobViewSchema = Schema.Struct({
  application: ListedApplicationSchema,
  /** When the application last moved to Applied, by itself or by the person. */
  appliedAt: Schema.NullOr(Schema.String),
  runs: Schema.Array(JobRunSchema),
  /** The helpers its runs asked, the first first. */
  helpers: Schema.Array(HelperSchema),
  ...askFields,
  ...JobActivitySchema.fields,
  /** Whether a due turn was asked for and is not over, though it may not be at work yet. */
  goingOn: Schema.Boolean,
  /** How the person fits the job, once the agent recorded it, which the fit card shows. */
  fit: Schema.NullOr(
    Schema.Struct({ strengths: Schema.Array(Schema.String), gaps: Schema.Array(Schema.String) }),
  ),
  /** The language the application goes out in, or null for a job an earlier build recorded. */
  language: Schema.NullOr(Schema.String),
  /**
   * The person's CVs, which the fit card offers, the one used last first, and any they removed that
   * this application names.
   */
  cvs: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      language: Schema.String,
      title: Schema.String,
      removed: Schema.optionalKey(Schema.Literal(true)),
    }),
  ),
  /** The card of the CV the last tailoring changed, once one did. */
  tailored: Schema.NullOr(
    Schema.Struct({
      ...TailoredCvSchema.fields,
      revision: Schema.optionalKey(CvRevision),
      /** The person's own file of the CV, which they may send in place of ApplyCalm's PDF. */
      original: Schema.optionalKey(CardFileSchema),
    }),
  ),
  /** The applications for the same job, once one of them is a fork. */
  family: Schema.optionalKey(FamilySchema),
  /** The waiting CV card offers to have two models tailor the CV. */
  twoModels: Schema.optionalKey(TwoModelsOfferSchema),
  /** Whether the fill turn is due, which Hand back starts while no turn works. */
  fillDue: Schema.Boolean,
  /** Whether any turn is due, which Try again starts while no turn works. */
  turnDue: Schema.Boolean,
  /**
   * Whether the due turn never started before the app last closed or the application left the line,
   * so the feed offers Continue.
   */
  leftOver: Schema.Boolean,
  /** Whether the application waits in the line for its turn (shared/waiting-line.ts). */
  waitsInLine: Schema.optionalKey(Schema.Literal(true)),
  /** When the application goes on by itself, as its usage limit has reset by then (shared/limits.ts). */
  limitWait: Schema.optionalKey(Schema.String),
  /** Whether it was to go on by itself and no longer will, as the person's yes held no more. */
  limitLapsed: Schema.optionalKey(Schema.Literal(true)),
  /** Whether it can go on by itself, with the agent and the sign-in that reached the limit. */
  limitGoesOn: Schema.optionalKey(Schema.Literal(true)),
  /** The fallback agent of Settings, where it can go on in place of the one at the limit. */
  limitFallback: Schema.optionalKey(NamedAgentSchema),
  /**
   * What the person wrote to the agent, the first first, each with when they sent it and the
   * files they attached to it.
   */
  messages: Schema.Array(ShownMessageSchema),
  ...clearFields,
  /** The files of each question the person answered with any, by the question's number. */
  answerFiles: Schema.optionalKey(
    Schema.Array(Schema.Struct({ question: Schema.Int, ...ShownFilesSchema.fields })),
  ),
  /** Whether a message or an answer may hold a file now: the job, route and site are ready. */
  takesPictures: Schema.Boolean,
  /**
   * Where each picture the app kept of a form handed over as ready is: its run, and how many
   * handoffs came before it in the run.
   */
  formPictures: Schema.Array(Schema.Struct({ run: Schema.Int, handoff: Schema.Int })),
  /** The ids of the forms its tabs hold, or Send it let go and that have not reached their site. */
  heldOpen: Schema.Array(Schema.String),
  /**
   * Those whose tab another application's turn has now, so Send it waits (Next 340). With them,
   * those gone whose end is not noted yet, which `heldOpen` leaves out, so Send it is off on them
   * until the line says how each ended, or goes as a newer form takes it (Next 344).
   */
  heldWaiting: Schema.Array(Schema.String),
  /** The agent its next turn runs with: the person's pick, or Settings' while there is none. */
  agent: PickedAgentSchema,
});
export type JobView = typeof JobViewSchema.Type;

export const parseStartResult = Schema.decodeUnknownSync(StartResultSchema);
export const parseSaveTabJobResult = Schema.decodeUnknownSync(SaveTabJobResultSchema);
export const parseOpenEmailResult = Schema.decodeUnknownSync(OpenEmailResultSchema);
export const parseJobView = Schema.decodeUnknownSync(JobViewSchema);
export const parseApplicationId = Schema.decodeUnknownSync(ApplicationIdSchema);
