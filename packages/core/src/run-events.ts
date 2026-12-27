// What an application's runs keep for the Workspace's feed: the agent's steps and words, the cards
// that wait on the person and their answers, and why a run ended early (ARCHITECTURE §6.2).
import { Schema } from "effect";
import { CallCame, CallDid } from "./run-calls.ts";

/** A step of the agent's that the feed names. A search turn's is the posting it found (§5). */
export const RunStep = Schema.Literals([
  "foundJob",
  "openedJob",
  "readJob",
  "foundApplyPage",
  "foundBoardForm",
]);

/**
 * Why a page's download was not kept: it was over the size one file may have, a newer one stopped
 * it as more came at once than may, the application's downloads folder or the disk had no room
 * for it, or the application's pages started more than may in one launch (ARCHITECTURE §4.5).
 */
export const DownloadWhy = Schema.Literals(["tooLarge", "displaced", "full", "disk", "tooMany"]);
export type DownloadWhy = typeof DownloadWhy.Type;

const Step = Schema.Struct({
  kind: Schema.Literal("step"),
  step: RunStep,
  /** The address the step acted on. */
  detail: Schema.optionalKey(Schema.String),
  links: Schema.optionalKey(Schema.Array(Schema.String)),
});
/** The agent's own words to the person, such as why it chose a route. */
const Said = Schema.Struct({ kind: Schema.Literal("agent"), text: Schema.String });
/** The run was started with the person's own Codex setup (ARCHITECTURE §3.3 override). */
const OwnSetup = Schema.Struct({ kind: Schema.Literal("ownSetup") });
const agentFields = {
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  /** The provider whose own command line tool ran, such as `claude`. */
  cli: Schema.optionalKey(Schema.Literals(["claude", "antigravity", "grok", "kiro"])),
  account: Schema.NullOr(Schema.String),
  accountName: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  effort: Schema.NullOr(Schema.String),
  serviceTier: Schema.NullOr(Schema.String),
};

/**
 * The Codex a run started (T3_FEATURES row 68): its account, null for the person's own, with the
 * name it had, and the model, effort and speed asked for, null for Codex's own.
 */
export const AgentUsed = Schema.Struct({
  kind: Schema.Literal("agentUsed"),
  ...agentFields,
});

/** An agent as a run names it, where it is kept by itself. */
export const AgentKept = Schema.Struct(agentFields);

/** An agent as a run names it. */
export type AgentUsed = Omit<typeof AgentUsed.Type, "kind">;

/** A call the agent made of one of ApplyCalm's tools, which only the detailed view shows. */
const Call = Schema.Struct({ kind: Schema.Literal("call"), did: CallDid, came: CallCame });

/**
 * The agent looked at the person's applications `applications` with a thread tool (§3.6). It holds
 * their ids alone, so a name goes with its application. `asksSteps` is on a fill's look, after which
 * each step in the page asks the person until the turn ends.
 */
const LookedAt = Schema.Struct({
  kind: Schema.Literal("lookedAt"),
  how: Schema.Literals(["found", "read"]),
  applications: Schema.Array(Schema.Int),
  asksSteps: Schema.optionalKey(Schema.Literal(true)),
});

/** What a run's host adds to its feed. A route, a site ask and its answer have calls of their own. */
export const RunEventInput = Schema.Union([Step, Said, OwnSetup, AgentUsed, Call, LookedAt]);
export type RunEventInput = typeof RunEventInput.Type;

/**
 * Why a run ended before its work was done: Codex would not run, as in an account's home that
 * changed since it was added (ARCHITECTURE §3.4), or set to a model a locked turn cannot run on, as
 * it is not in Codex's own list (Question 105), stopped, or ended the turn with an error whose
 * words the run keeps as `said` (gap review of 2026-12-13, finding 22), the person's account reached
 * its usage limit, the person's Stop, the
 * person's Take control of the tab while the agent filled (ARCHITECTURE §4.3), the job's
 * posting closed before the person applied (§6.3), or the tools ended the turn at a page off the
 * public web (§4.4, Question 77) or as its page crashed (§9). A search turn ends so when it named no page
 * one of its searches listed, or when its searches listed no page at all (§5).
 */
export const RunEndReason = Schema.Literals([
  "tinyfishKey",
  "openCodeSearch",
  "openCodeCleanup",
  "openCodeFailed",
  "openCodeEffort",
  "piFailed",
  "piEffort",
  "piLink",
  "cliFailed",
  "cliEffort",
  "cliMissing",
  "cliSignedOut",
  "cliLink",
  "codexMissing",
  "codexVersion",
  "signedOut",
  "signInLocked",
  "serverName",
  "homeChanged",
  "folderUnusable",
  "accountFolderChanged",
  "accountRemoved",
  "modelNotListed",
  "picturesUnsupported",
  "excludedCv",
  "stopped",
  "codexError",
  "usageLimit",
  "byPerson",
  "tookControl",
  "otherApplication",
  "postingClosed",
  "notPublic",
  "tabCrashed",
  "noPage",
  "noResults",
]);
export type RunEndReason = typeof RunEndReason.Type;

/**
 * How far a provider's own tool came before it failed: as the harness starts it, connects to it,
 * checks its tools and model, or once it works. It holds nothing of what the tool said.
 */
export const AgentStep = Schema.Literals([
  "config",
  "launch",
  "startup",
  "status",
  "models",
  "initialize",
  "capabilities",
  "new",
  "selection",
  "lockdown",
  "transport",
  "closed",
  "prompt",
]);
export type AgentStep = typeof AgentStep.Type;

const Ended = Schema.Struct({
  kind: Schema.Literal("ended"),
  reason: RunEndReason,
  said: Schema.optionalKey(Schema.String),
  /** When the usage limit the turn ended at resets, if its agent said so. */
  resetsAt: Schema.optionalKey(Schema.String),
  /** The person's Send it on a held form stopped this job link's turn. An older build reads a Stop. */
  sentForm: Schema.optionalKey(Schema.Literal(true)),
  /** The person ended this turn by force, as its agent did not answer Stop. An older build reads a Stop. */
  forced: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The app closed on this turn, by a quit or a crash, with the tab the agent's or the person's
   * (resume.ts). An older build reads a stop.
   */
  cutOff: Schema.optionalKey(Schema.Literals(["agent", "person"])),
  /** For `cliFailed`: where the tool stopped. An older build reads the failure without it. */
  step: Schema.optionalKey(AgentStep),
});
/** The person's Codex sends runs to a provider they have not confirmed (ARCHITECTURE §3.3). */
const AsksProvider = Schema.Struct({
  kind: Schema.Literal("provider"),
  provider: Schema.String,
  /** ApplyCalm cannot tell the provider's address, so it asks before every run. */
  eachTime: Schema.optionalKey(Schema.Literal(true)),
});

/** What a run that ends early keeps as its last event, for the feed. */
export const RunEndNote = Schema.Union([Ended, AsksProvider]);
export type RunEndNote = typeof RunEndNote.Type;

const Cites = Schema.Array(Schema.Int);

/**
 * A change to the chosen CV that a tailoring turn kept, as the CV engine's `Patch` holds it
 * (resume-engine/patches.ts), which checked it first. Each cites the profile entries it draws on.
 * It holds what it changes, as its `BoundPatch` does: the summary or the words of its line in
 * `line`, how many lines of its entry had those in `copies`, or the skills in `was`.
 */
export const KeptPatch = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("replace_summary"),
    text: Schema.String,
    cites: Cites,
    line: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("reorder_skills"),
    skills: Schema.Array(Schema.String),
    cites: Cites,
    was: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  Schema.Struct({
    kind: Schema.Literal("rewrite_bullet"),
    entry: Schema.Int,
    bullet: Schema.Int,
    text: Schema.String,
    cites: Cites,
    line: Schema.optionalKey(Schema.String),
    copies: Schema.optionalKey(Schema.Int),
  }),
  Schema.Struct({
    kind: Schema.Literal("add_bullet"),
    entry: Schema.Int,
    before: Schema.Int,
    text: Schema.String,
    cites: Cites,
    line: Schema.optionalKey(Schema.NullOr(Schema.String)),
    copies: Schema.optionalKey(Schema.Int),
  }),
  Schema.Struct({
    kind: Schema.Literal("remove_bullet"),
    entry: Schema.Int,
    bullet: Schema.Int,
    cites: Cites,
    line: Schema.optionalKey(Schema.String),
    copies: Schema.optionalKey(Schema.Int),
  }),
]);
export type KeptPatch = typeof KeptPatch.Type;

/** Why the agent stopped and gave the tab to the person (ARCHITECTURE §4.3). */
export const PauseReason = Schema.Literals([
  "ready_to_submit",
  "captcha_or_verification",
  "login_required",
  "unknown_question",
  "sensitive_field",
  "button_needs_human",
  "site_not_confirmed",
]);
export type PauseReason = typeof PauseReason.Type;

/**
 * Where a filled value came from: the person's answer on a card of the application, an answer they
 * saved, or a fact of the profile, when it matches one, and otherwise none of these.
 */
export const FilledFrom = Schema.Literals(["answered", "saved", "profile", "other"]);

/**
 * What the agent of a run with the person's own setup asks before it acts: to run a command, change
 * files, use folders or the network, use a tool of the person's own MCP server, or have words of
 * theirs.
 */
export const ApprovalKind = Schema.Literals([
  "command",
  "files",
  "permissions",
  "server",
  "questions",
  // Steps in the page, which ApplyCalm asks about itself, with any agent (step-modes.ts).
  "steps",
  // A new application the agent proposes, which ApplyCalm asks about itself too.
  "application",
]);
export type ApprovalKind = typeof ApprovalKind.Type;

/** The job of a new application the agent suggested. */
export const SuggestedJob = Schema.Struct({ company: Schema.String, role: Schema.String });
export type SuggestedJob = typeof SuggestedJob.Type;

/**
 * The person's yes or no to a request, or that its turn ended or took it back before either. A yes
 * is `overtaken` when the files or the page had changed since, or when the application it was to
 * add could not be kept, and the agent heard no.
 */
export const ApprovalAnswer = Schema.Literals(["allowed", "refused", "unanswered", "overtaken"]);
export type ApprovalAnswer = typeof ApprovalAnswer.Type;

const at = { at: Schema.String };

/** Why the CV card asks though the person chose a CV from a list of jobs (job-yes.ts). */
export const CvAsksAgain = Schema.Union([
  Schema.Struct({ why: Schema.Literals(["gone", "changed"]) }),
  /** The full posting demands what the list did not name. */
  Schema.Struct({ why: Schema.Literal("gap"), gap: Schema.String }),
]);
export type CvAsksAgain = typeof CvAsksAgain.Type;
/** A status of an application at work, which it moved to Applied from by itself. */
export const WorkStatus = Schema.Literals(["in_progress", "needs_you", "ready"]);

/** An event this build adds to a run's feed. */
export const NewRunEvent = Schema.Union([
  Schema.Struct({ ...Step.fields, ...at }),
  Schema.Struct({ ...Said.fields, ...at }),
  Schema.Struct({ ...OwnSetup.fields, ...at }),
  Schema.Struct({ ...AgentUsed.fields, ...at }),
  Schema.Struct({ ...Call.fields, ...at }),
  Schema.Struct({ ...LookedAt.fields, ...at }),
  /** The address the agent is about to fill, and the host the person confirms or not. */
  Schema.Struct({
    kind: Schema.Literal("site"),
    address: Schema.String,
    domain: Schema.String,
    /** The form is a job board's own. */
    board: Schema.optionalKey(Schema.Literal(true)),
    /** It looks like a government portal, which the person fills. A yes says it is none (portal.ts). */
    portal: Schema.optionalKey(Schema.Literal(true)),
    /** On a portal's card, the form is a job board's own if the site is no portal. */
    onBoard: Schema.optionalKey(Schema.Literal(true)),
    /** The address is a frame's inside the form's page, on another site (frame-ask.ts). */
    framed: Schema.optionalKey(Schema.Literal(true)),
    /** On a frame's card, as on a question (below). */
    needsHandBack: Schema.optionalKey(Schema.Literal(true)),
    /** The person took back their yes in Settings and asked for the card again (site-again.ts). */
    again: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  Schema.Struct({ kind: Schema.Literal("siteAnswer"), confirmed: Schema.Boolean, ...at }),
  /** The application began as a fork of another, whose job, CV and answers it holds (forks.ts). */
  Schema.Struct({ kind: Schema.Literal("forked"), ...at }),
  /**
   * The CV the agent proposes for the job, and why, which the fit card shows (fit.ts). `again` says
   * why it asks though the person chose a CV from a list of jobs (job-yes.ts).
   */
  Schema.Struct({
    kind: Schema.Literal("fit"),
    cv: Schema.Int,
    reasons: Schema.Array(Schema.String),
    again: Schema.optionalKey(CvAsksAgain),
    ...at,
  }),
  /**
   * The CV the person chose on the fit card. `two` says that one press gave it to two models: the
   * application of the other one, and on the first of the two whose version its person kept
   * (compare-cvs.ts). `ahead` says that they chose it from a list of jobs, for the agent to adjust
   * or to go as it is. An older build reads a plain choice.
   */
  Schema.Struct({
    kind: Schema.Literal("cvChoice"),
    cv: Schema.Int,
    two: Schema.optionalKey(
      Schema.Struct({ with: Schema.Int, kept: Schema.optionalKey(Schema.Int) }),
    ),
    ahead: Schema.optionalKey(Schema.Literals(["adjust", "asIs"])),
    ...at,
  }),
  /** The person gave up the CV that this run's turn worked on, which came from a copy (bring-back.ts). */
  Schema.Struct({ kind: Schema.Literal("cvGivenUp"), ...at }),
  /** The person skipped the job on the fit card. */
  Schema.Struct({ kind: Schema.Literal("skip"), ...at }),
  /** The person has no CV, so no turn could propose one. */
  Schema.Struct({ kind: Schema.Literal("noCv"), ...at }),
  /** The attachments the turn worked without, by name, as their files were gone. */
  Schema.Struct({
    kind: Schema.Literal("missingFiles"),
    files: Schema.Array(Schema.String),
    ...at,
  }),
  /** The changes to CV `cv` a tailoring turn kept, which wait on the person (tailor.ts). */
  Schema.Struct({
    kind: Schema.Literal("tailor"),
    cv: Schema.Int,
    patches: Schema.Array(KeptPatch),
    /**
     * They came from the fork `fork`, and what the application had before them (bring-back.ts).
     * `off` holds the ones off now, where the person kept them with some turned off.
     */
    brought: Schema.optionalKey(
      Schema.Struct({
        fork: Schema.Int,
        cv: Schema.NullOr(Schema.Int),
        language: Schema.NullOr(Schema.String),
        status: WorkStatus,
        off: Schema.optionalKey(Schema.Array(Schema.Int)),
      }),
    ),
    ...at,
  }),
  /**
   * The person's comments on the changes that wait, each with its change's place, the card's line
   * it is about and their words, and the changes they had turned off: the agent is to propose its
   * changes again (tailor-ask.ts). `offNow` holds those off now, once they moved a switch since.
   */
  Schema.Struct({
    kind: Schema.Literal("tailorAsked"),
    comments: Schema.Array(
      Schema.Struct({ index: Schema.Int, line: Schema.String, text: Schema.String }),
    ),
    dropped: Schema.Array(Schema.Int),
    offNow: Schema.optionalKey(Schema.Array(Schema.Int)),
    ...at,
  }),
  /** The person approved the CV with the changes at the places `kept`, saved as PDF `file`. */
  Schema.Struct({
    kind: Schema.Literal("tailorApproved"),
    kept: Schema.Array(Schema.Int),
    file: Schema.String,
    ...at,
  }),
  /**
   * A field the agent filled, by the name the page gives it, the named groups around it, the
   * outermost first, and how many fields of its name and groups came before it on the page,
   * when any did. Its value's source is kept when it matched one (fill.ts).
   */
  Schema.Struct({
    kind: Schema.Literal("filled"),
    field: Schema.String,
    groups: Schema.optionalKey(Schema.Array(Schema.String)),
    nth: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
    from: FilledFrom,
    ...at,
  }),
  /** A file of the application's folder the agent attached to the field `field`. */
  Schema.Struct({
    kind: Schema.Literal("attached"),
    field: Schema.String,
    file: Schema.String,
    ...at,
  }),
  /** The agent stopped and gave the tab to the person, for `reason`, with its words to them. */
  Schema.Struct({
    kind: Schema.Literal("handoff"),
    reason: PauseReason,
    message: Schema.String,
    /** The host the tab was on when a job link's turn gave it over, as at a sign-in. */
    site: Schema.optionalKey(Schema.String),
    /** The form is on what looks like a government portal, which a site card asks about. */
    portal: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /**
   * A question the agent asked the person, the `number`th of its application, with its draft,
   * whether the person may save the answer for later applications, and whether it takes only Yes
   * or No, which a question asked before Question 79 never does (questions.ts).
   */
  Schema.Struct({
    kind: Schema.Literal("question"),
    number: Schema.Int,
    question: Schema.String,
    draft: Schema.String,
    /** The code of the language the agent said its draft is in, which older events lack. */
    draftLanguage: Schema.optionalKey(Schema.String),
    saveable: Schema.Boolean,
    yesNo: Schema.optionalKey(Schema.Literal(true)),
    /** The saved answer `draft` puts in the form's language, as the person saved it. */
    original: Schema.optionalKey(Schema.Struct({ text: Schema.String, language: Schema.String })),
    /** The form's own options for the field, which the person may pick one of. */
    options: Schema.optionalKey(Schema.Array(Schema.String)),
    /** The tab changed hands without a handoff or an early end in the feed. */
    needsHandBack: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /** The person's answer to question `number`, and whether they saved it for later applications. */
  Schema.Struct({
    kind: Schema.Literal("answer"),
    number: Schema.Int,
    text: Schema.String,
    saved: Schema.Boolean,
    ...at,
  }),
  /**
   * The `number`th time the run asked the person before it acted, and the name of the MCP server
   * that asked. What it wanted to do is kept nowhere (approvals.ts), but for the company and role of
   * a new application it suggested. Once the person added that, its id in the answer names it.
   */
  Schema.Struct({
    kind: Schema.Literal("approval"),
    number: Schema.Int,
    asks: ApprovalKind,
    server: Schema.optionalKey(Schema.String),
    job: Schema.optionalKey(SuggestedJob),
    ...at,
  }),
  /** How request `number` of the run ended. */
  Schema.Struct({
    kind: Schema.Literal("approvalAnswer"),
    number: Schema.Int,
    answer: ApprovalAnswer,
    /** The application a yes added. */
    added: Schema.optionalKey(Schema.Int),
    ...at,
  }),
  Schema.Struct({ ...Ended.fields, ...at }),
  Schema.Struct({ ...AsksProvider.fields, ...at }),
  /**
   * A file a page in the tab downloaded, by the agent's act or the person's: the name it was kept
   * under in the application's `downloads` folder, or the page's name for it when it was not kept,
   * with why when a limit stopped it.
   */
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
  Schema.Struct({
    kind: Schema.Literal("heldLetGo"),
    form: Schema.String,
    /** The app or the person found since that this form was not the application (fork-hold.ts). */
    notApplication: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /**
   * The page at `site` said the application the person sent arrived, so it moved to Applied by
   * itself, from the status `from` (sent-forms.ts).
   */
  Schema.Struct({
    kind: Schema.Literal("applied"),
    site: Schema.String,
    from: WorkStatus,
    ...at,
  }),
  /**
   * The page of a form filled before was gone as the agent filled the form again, or as the person
   * asked it to (fill.ts). An earlier build takes it for an event it can't show.
   */
  Schema.Struct({ kind: Schema.Literal("formGone"), ...at }),
  /** The app closed on a form that waited as ready, and the page it was on with it (fill.ts). */
  Schema.Struct({ kind: Schema.Literal("pageClosed"), ...at }),
  /** The person sent a form on `site` that may have been the application. Only the last is kept. */
  Schema.Struct({
    kind: Schema.Literal("maybeSent"),
    site: Schema.String,
    /** The person said since that the employer did not get it, so it counts as sent no more. */
    notArrived: Schema.optionalKey(Schema.Literal(true)),
    ...at,
  }),
  /** The prepared pack for a job-board-only application (PRD, Journey C1). */
  Schema.Struct({
    kind: Schema.Literal("pack"),
    file: Schema.String,
    answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
    note: Schema.String,
    ...at,
  }),
  /** The drafted application email for an email route (PRD, Journey C2). */
  Schema.Struct({
    kind: Schema.Literal("emailDraft"),
    to: Schema.String,
    subject: Schema.String,
    body: Schema.String,
    file: Schema.String,
    ...at,
  }),
]);
export type NewRunEvent = typeof NewRunEvent.Type;

/**
 * An end a newer build saved, for a reason this build doesn't know and with any fields of its own.
 * It reads as saved, so a run that takes more events writes it back unchanged.
 */
const LaterEnd = Schema.StructWithRest(
  Schema.Struct({ ...Ended.fields, reason: Schema.String, ...at }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);

/** An event of a run's feed as saved: one this build adds, or an end a newer build saved. */
export const RunEvent = Schema.Union([NewRunEvent, LaterEnd]);
export type RunEvent = typeof RunEvent.Type;

/** Whether this build knows the saved event `event`. */
export const isKnownEvent = Schema.is(RunEvent);

/**
 * An event a newer build saved that this build can't read, of a kind it doesn't know or of one it
 * knows with a value it doesn't, such as a new step, with any fields of its own (Next 339).
 */
const LaterEvent = Schema.StructWithRest(Schema.Struct({ kind: Schema.String }), [
  Schema.Record(Schema.String, Schema.Unknown),
]);

const SavedEvent = Schema.Union([RunEvent, LaterEvent]);
type SavedEvent = typeof SavedEvent.Type;

/**
 * A run's events as saved, as JSON: those this build knows, which `isKnownEvent` picks out, and
 * those it can't read. Each is checked, not rebuilt, so it keeps every field it was written with,
 * and a run writes back the fields a newer build added too (Next 339).
 */
export const SavedEventsJson = Schema.fromJsonString(
  Schema.Array(Schema.declare(Schema.is(SavedEvent))),
);

/** The events of `saved` this build can show, and how many it can't, where there are any. */
export function shownOf(saved: readonly SavedEvent[]) {
  const events = saved.filter(isKnownEvent);
  const hidden = saved.length - events.length;
  return hidden === 0 ? { events } : { events, hidden };
}
