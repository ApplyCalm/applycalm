// The run a job link starts, as the page shows it, and what the page sends about it (ARCHITECTURE
// §5). The main process checks each input with these schemas (rule 26), and the preload each answer.
import { LanguageCode } from "@applycalm/core/languages";
import { DownloadWhy, RunEndReason } from "@applycalm/core/run-events";
import { Schema } from "effect";
import { ListedApplicationSchema } from "./applications.ts";
import { SENT_MAX } from "./sent-job.ts";
import {
  CliProviderSchema,
  CodexAccountIdSchema,
  CliModelId,
  OpenCodeModelId,
  SafeSingleLine,
} from "./settings.ts";

/** What the person sent from the box of a new application: a job link, or a company and role. */
export const SentLinkSchema = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(SENT_MAX),
);

/** An application, by the id the Applications page knows it by. */
export const ApplicationIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

export const StopJobSchema = Schema.Struct({
  application: ApplicationIdSchema,
  turnId: Schema.UndefinedOr(Schema.Int),
});

export const FillTurnSchema = Schema.Struct({
  application: ApplicationIdSchema,
  turnId: Schema.Int,
});

// During a handoff the person has the tab, but the turn can still be working.
const BrowserActivitySchema = Schema.Union([
  Schema.Literals(["idle", "reading", "person"]),
  FillTurnSchema,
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
});
export type SiteAnswer = typeof SiteAnswerSchema.Type;

const answered = {
  application: ApplicationIdSchema,
  number: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  save: Schema.Boolean,
};

/**
 * The person's answer on question card `number`, and whether they asked to save it: their words, or
 * a Yes or No on a held question (Question 79).
 */
export const QuestionAnswerSchema = Schema.Union([
  Schema.Struct({
    ...answered,
    text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4000)),
  }),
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
});
export type AgentMessage = typeof AgentMessageSchema.Type;

/** The CV the person chose on the fit card, by its id, and the language to apply in. */
export const CvChoiceSchema = Schema.Struct({
  application: ApplicationIdSchema,
  cv: Schema.String.check(Schema.isPattern(/^\d{1,9}$/)),
  language: LanguageCode,
});
export type CvChoice = typeof CvChoiceSchema.Type;

/** The person's Approve CV, with the changes they kept, by their place in the tailoring's list. */
/**
 * The agent an application's next turns run with (T3_FEATURES row 68): a Codex account, null for
 * the person's own, and its model, effort and speed, each null for Codex's own.
 */
export const AgentSchema = Schema.Struct({
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  cli: Schema.optionalKey(CliProviderSchema),
  account: Schema.NullOr(CodexAccountIdSchema),
  model: Schema.NullOr(SafeSingleLine(200)),
  effort: Schema.NullOr(SafeSingleLine(40)),
  serviceTier: Schema.NullOr(SafeSingleLine(40)),
});
export type Agent = typeof AgentSchema.Type;

/** The part of an application's agent the person picked in its message box. */
export const AgentPickSchema = Schema.Struct({
  application: ApplicationIdSchema,
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  cli: Schema.optionalKey(CliProviderSchema),
  account: Schema.optionalKey(AgentSchema.fields.account),
  model: Schema.optionalKey(AgentSchema.fields.model),
  effort: Schema.optionalKey(AgentSchema.fields.effort),
  serviceTier: Schema.optionalKey(AgentSchema.fields.serviceTier),
});
export type AgentPick = typeof AgentPickSchema.Type;

const CvRevision = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

export const CvApprovalSchema = Schema.Struct({
  application: ApplicationIdSchema,
  revision: CvRevision,
  kept: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))).check(
    Schema.isMaxLength(100),
  ),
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
  Schema.Struct({
    kind: Schema.Literal("site"),
    address: Schema.String,
    domain: Schema.String,
    /** The form is a job board's own. */
    board: Schema.optionalKey(Schema.Literal(true)),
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
  Schema.Struct({ kind: Schema.Literal("cvChoice"), cv: Schema.Int, ...at }),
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
  Schema.Struct({
    kind: Schema.Literal("ended"),
    reason: RunEndReason,
    said: Schema.optionalKey(Schema.String),
    sentForm: Schema.optionalKey(Schema.Literal(true)),
    /** The app closed on this turn, with the tab the agent's or the person's. */
    cutOff: Schema.optionalKey(Schema.Literals(["agent", "person"])),
    ...at,
  }),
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
  Schema.Struct({
    kind: Schema.Literal("download"),
    file: Schema.String,
    kept: Schema.Boolean,
    why: Schema.optionalKey(DownloadWhy),
    ...at,
  }),
  /**
   * A form a page in the tab sent with no press of the person's, which ApplyCalm held for Send it:
   * its id, the id of its tab, and the site it goes to (ARCHITECTURE §4.4).
   */
  Schema.Struct({
    kind: Schema.Literal("held"),
    form: Schema.String,
    site: Schema.String,
    ...at,
  }),
  /** The held form `form` reached its site after Send it, had no answer from it, or ended unsent. */
  Schema.Struct({
    kind: Schema.Literal("heldEnded"),
    form: Schema.String,
    sent: Schema.Boolean,
    /** Send it let the form go, and its site gave no answer. */
    noAnswer: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /**
   * Send it let the held form `form` go, noted before it went, so a form whose site had not answered
   * when the app quit says it had no answer.
   */
  Schema.Struct({ kind: Schema.Literal("heldLetGo"), form: Schema.String, ...at }),
  /** The site said the application the person sent arrived, so it moved to Applied by itself. */
  Schema.Struct({
    kind: Schema.Literal("applied"),
    site: Schema.String,
    from: Schema.Literals(["in_progress", "needs_you", "ready"]),
    ...at,
  }),
  /** The person sent a form on `site` that may have been the application. */
  Schema.Struct({ kind: Schema.Literal("maybeSent"), site: Schema.String, ...at }),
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

/** A line of the tailored CV's card, with the change that wrote or removed it, if one did. */
const CardLineSchema = Schema.Struct({
  /** The line as the change leaves it, or the line that goes when the change removes it. */
  text: Schema.String,
  /** The line a rewriting change replaced. */
  was: Schema.optionalKey(Schema.String),
  change: Schema.optionalKey(
    Schema.Struct({
      /** None in a card an approval saved before 2026-12-08, whose changes removed no line. */
      kind: Schema.optionalKey(Schema.Literals(["added", "removed", "rewritten"])),
      /** The change's place in the tailoring's list, by which the person keeps it. */
      index: Schema.Int,
      /** The names of the profile entries the change draws on. */
      sources: Schema.Array(Schema.String),
    }),
  ),
});

/** The tailored CV's card: the CV as it prints, each change on its line (ARCHITECTURE §7). */
export const TailoredCvSchema = Schema.Struct({
  language: Schema.String,
  name: Schema.String,
  headline: Schema.String,
  sections: Schema.Array(
    Schema.Struct({ heading: Schema.String, lines: Schema.Array(CardLineSchema) }),
  ),
});
export type TailoredCv = typeof TailoredCvSchema.Type;

/** Tab control must remain available even when the saved application cannot be read. */
const JobActivitySchema = Schema.Struct({
  /** A pending Stop must follow the same turn across a reload, even without a saved feed. */
  turnId: Schema.optionalKey(Schema.Int),
  working: Schema.Boolean,
  /** Whether the turn at work drives the tab, as a fill turn does (ARCHITECTURE §4.3). */
  drives: Schema.Boolean,
  /** Whether the tab that turn drives is the person's now, though the turn still works. */
  personsTab: Schema.Boolean,
});
export type JobActivity = typeof JobActivitySchema.Type;
export const parseJobActivity = Schema.decodeUnknownSync(JobActivitySchema);

/** An application and its runs, the first first, and whether a turn is at work now. */
export const JobViewSchema = Schema.Struct({
  application: ListedApplicationSchema,
  /** When the application last moved to Applied, by itself or by the person. */
  appliedAt: Schema.NullOr(Schema.String),
  runs: Schema.Array(JobRunSchema),
  ...JobActivitySchema.fields,
  /** How the person fits the job, once the agent recorded it, which the fit card shows. */
  fit: Schema.NullOr(
    Schema.Struct({ strengths: Schema.Array(Schema.String), gaps: Schema.Array(Schema.String) }),
  ),
  /** The language the application goes out in, or null for a job an earlier build recorded. */
  language: Schema.NullOr(Schema.String),
  /** The person's CVs, which the fit card offers, the one used last first. */
  cvs: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      language: Schema.String,
      title: Schema.String,
    }),
  ),
  /** The card of the CV the last tailoring changed, once one did. */
  tailored: Schema.NullOr(
    Schema.Struct({ ...TailoredCvSchema.fields, revision: Schema.optionalKey(CvRevision) }),
  ),
  /** Whether the fill turn is due, which Hand back starts while no turn works. */
  fillDue: Schema.Boolean,
  /** Whether any turn is due, which Try again starts while no turn works. */
  turnDue: Schema.Boolean,
  /** Whether the due turn never started before the app last closed, so the feed offers Continue. */
  leftOver: Schema.Boolean,
  /**
   * What the person wrote to the agent, the first first, each with when they sent it and the
   * pictures they attached to it, by number and name. A picture's bytes are asked for one by one.
   */
  messages: Schema.Array(
    Schema.Struct({
      text: Schema.String,
      sentAt: Schema.String,
      pictures: Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String })),
      otherFiles: Schema.optionalKey(
        Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String })),
      ),
      documents: Schema.optionalKey(
        Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String, size: Schema.Int })),
      ),
    }),
  ),
  /** Whether a message may hold a picture now: the job, its route and its site are ready. */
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
  agent: AgentSchema,
});
export type JobView = typeof JobViewSchema.Type;

export const parseStartResult = Schema.decodeUnknownSync(StartResultSchema);
export const parseSaveTabJobResult = Schema.decodeUnknownSync(SaveTabJobResultSchema);
export const parseOpenEmailResult = Schema.decodeUnknownSync(OpenEmailResultSchema);
export const parseJobView = Schema.decodeUnknownSync(JobViewSchema);
export const parseApplicationId = Schema.decodeUnknownSync(ApplicationIdSchema);
