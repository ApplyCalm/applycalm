// The shapes of the preview's made-up data. Step 7 replaces them with the app's own records.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { DownloadWhy } from "@applycalm/core/run-events";
import { type Language, SOURCE_LANGUAGE } from "../../shared/languages.ts";
import type { HelperRow } from "./helper-row.ts";
import type { CardFile } from "../../shared/job.ts";
import type { ShownFields, ShownFiles, ShownMentions } from "../../shared/job-message.ts";
import type { LineEntry } from "../../shared/waiting-line.ts";
import type { Money } from "../format.ts";
import type { ApprovalItem } from "../workspace/approval-item.ts";
import type { SuggestedItem } from "../workspace/suggested-item.ts";
import type { CallRow } from "../workspace/call-row.ts";
import type { Looks } from "../workspace/live-looks.ts";
import type { LimitEnd } from "../workspace/limit-end.ts";
import type { NamedCvFile, SentCv, UsedCv } from "./cv-model.ts";
import type { RunEnd } from "./run-end.ts";
import type { CopyMadeItem, ForkCv, ForkedItem, Kin, Relatives } from "../workspace/fork-item.ts";

/** Text the agent wrote, in the person's language. */
export interface Local extends Partial<Readonly<Record<Language, string>>> {
  readonly en: string;
  readonly ar: string;
}

/** The text in `language`, or as it was first written when that language has none of its own. */
export const wordsIn = (text: Local, language: Language): string =>
  text[language] ?? text[SOURCE_LANGUAGE];

export type Status =
  | "inbox"
  | "inProgress"
  | "needsYou"
  | "ready"
  | "applied"
  | "interview"
  | "offer"
  | "archived";

/** "portal" is a government job portal, which the person fills by hand. The app keeps it as a board. */
export type Route = "site" | "board" | "email" | "portal";

/** What a row that waits on the person names as the next step. */
export type Waiting =
  | "site"
  | "portal"
  | "frameSite"
  | "fit"
  | "question"
  | "approval"
  /** The agent suggested a new application. */
  | "suggestion"
  | "cvChanges"
  /** A helper waits for the person's yes to who gets the details. */
  | "helper"
  | "page"
  | "form"
  | "ready"
  /** The page of the filled form closed, so the form is to be filled again. */
  | "refill"
  /** Another application for its job was sent, or its form waits for the person to ask for it. */
  | "goAhead"
  /** The agent stopped before it finished. */
  | "stopped"
  | "noCv"
  /** It waited for a CV, and the person added one since. */
  | "tryAgain"
  | "provider"
  | "savedStatus";

export type Step =
  | "foundJob"
  | "openedJob"
  | "readJob"
  | "foundApplyPage"
  | "foundBoardForm"
  | "readProfile"
  | "comparedFit"
  | "wroteCv"
  | "savedPdf"
  | "approvedOwnCv"
  | "openedForm"
  | "filledContact"
  /** Fields of the form, which its detail names as the page does. */
  | "filledFields"
  | "attachedCv"
  | "filledHistory"
  | "usedSaved"
  | "checkedForm"
  | "stoppedBeforeSubmit"
  | "filling";

/**
 * An agent as the feed and the message box name it: a Codex account's name, null for the person's
 * own, and the model, effort and speed asked for, each null for Codex's own.
 */
export interface AgentWords {
  readonly pi?: true;
  readonly openCode?: true;
  readonly cli?: CliProvider;
  readonly name: string | null;
  readonly model: string | null;
  readonly effort: string | null;
  readonly serviceTier: string | null;
}

/** A part of an agent the person picks beside its account. */
export type AgentPart = "model" | "effort" | "speed";

export interface StepRow {
  readonly at: Date;
  readonly step: Step;
  /** An address, a file or a question the step acted on. */
  readonly detail?: string;
  readonly links?: readonly string[];
}

export type RunRow = StepRow | CallRow;

export interface CvLine {
  readonly text: string;
  /** The line this one replaces, for a rewritten line. */
  readonly was?: string;
  readonly change?: {
    readonly kind: "added" | "removed" | "rewritten";
    /** The profile entry the line comes from. */
    readonly source: string;
    readonly kept: boolean;
    /** The change's place in a live tailoring's list, by which the person keeps it. */
    readonly index?: number;
  };
}

export interface CvSection {
  readonly heading: string;
  readonly lines: readonly CvLine[];
}

export type FeedItem =
  | {
      readonly kind: "run";
      readonly at: Date;
      readonly seconds: number | null;
      readonly steps: readonly RunRow[];
      readonly live?: boolean;
      /** The run at work was stopped and still ends. */
      readonly stopping?: boolean;
      /** As a message's. */
      readonly aside?: number;
    }
  | {
      readonly kind: "agent";
      readonly at: Date;
      readonly text: Local;
      /** As a message's. */
      readonly aside?: number;
    }
  /**
   * A message the person wrote to the agent, in whichever language they wrote it, with the
   * pictures they attached to it, by number and name.
   */
  | {
      readonly kind: "person";
      readonly at: Date;
      readonly text: string;
      /** Comments on the CV's changes, each with the line it is about, where `text` is their words. */
      readonly comments?: readonly { readonly line: string; readonly text: string }[];
      readonly pictures?: readonly { readonly id: number; readonly name: string }[];
      readonly otherFiles?: readonly { readonly id: number; readonly name: string }[];
      readonly documents?: readonly {
        readonly id: number;
        readonly name: string;
        readonly size: number;
      }[];
      /** The fields of the page the message is about. */
      readonly fields?: ShownFields;
      /** What the message mentions. */
      readonly mentions?: ShownMentions;
      /** No turn has read it, and the person may change it or take it back, named so. */
      readonly queued?: {
        readonly message: number;
        readonly sentAt: string;
        /** It is on its way into the turn at work, so it is the agent's to read. */
        readonly steering?: true;
      };
      /** The run at work read it, as the person sent it into that run. */
      readonly steered?: true;
      /** The person can edit from here, and names the message so. */
      readonly editFrom?: { readonly message: number; readonly sentAt: string };
      /** "Edit from here" took it from every later turn, on the line with this `rewind`. */
      readonly aside?: number;
    }
  | {
      readonly kind: "site";
      readonly at: Date;
      readonly address: string;
      /** The host the person answers about, which a live card sends with the answer. */
      readonly domain?: string;
      /** The form is a job board's own, so the card asks whether to fill it there. */
      readonly board?: true;
      /** It looks like a government job portal, which the person fills by hand. */
      readonly portal?: true;
      /** On a portal's card, the form is a job board's own if the site is no portal. */
      readonly onBoard?: true;
      /** The person can still say that the site is no portal, or that it is one after all. */
      readonly change?: true;
      /** The address is a frame's inside the form's page, on another site. */
      readonly framed?: true;
      /** The form is on Ashby, which saves each answer before Submit, so the card says so. */
      readonly ashby?: true;
      /** The person's answer: yes confirms the site, and no sends the agent to look again, or a board's job to a pack. */
      readonly answer?: "yes" | "no";
    }
  | {
      readonly kind: "fit";
      readonly at: Date;
      /** The CV the agent proposes for the job, or the one the person chose. */
      readonly cv: string;
      /** The person's CVs, which the card offers. */
      readonly cvs: readonly FitCv[];
      /** The language the application goes out in: the posting's, or the one the person chose. */
      readonly language?: string;
      /** Why the agent proposes that CV. */
      readonly reasons: readonly Local[];
      readonly strengths: readonly Local[];
      readonly gaps: readonly Local[];
      readonly chosen: boolean;
      /** They gave the CV to two models. */
      readonly two?: true;
      /** The person chose Skip, and the application moved to Archived. */
      readonly skipped?: true;
      /** The person chose Skip, then moved the application back into work, so the card waits. */
      readonly reopened?: true;
      /** The posting closed before the person applied, so an unanswered card no longer waits. */
      readonly closed?: true;
    }
  | {
      readonly kind: "cv";
      readonly at: Date;
      readonly language: string;
      readonly name: string;
      readonly headline: string;
      readonly sections: readonly CvSection[];
      /** The person's own file of the CV, which may go in place of the PDF of what is shown. */
      readonly original?: CardFile;
      readonly approvedAt?: Date;
      /** The file this employer gets, once the CV is approved. */
      readonly file?: NamedCvFile;
      /** Approve CV was pressed, and the PDF was not saved. */
      readonly saveFailed?: true;
      /** The agent is at work on the person's comments, and its next changes replace these. */
      readonly revising?: true;
      /** What the card of a fork, or of one its CV came back to, offers beside its approval. */
      readonly fork?: ForkCv;
      /** The agent has not answered the person's comments, and what goes on with them, if a press does. */
      readonly unanswered?: "tryAgain" | "goOn" | "later";
    }
  | {
      readonly kind: "question";
      readonly at: Date;
      /** The question's number in its application, by which the live card sends the answer. */
      readonly number?: number;
      readonly question: string;
      /** The agent's draft, and once sent, the person's answer. */
      readonly draft: string;
      readonly sentAt?: Date;
      readonly saved: boolean;
      /** A question about this job only, whose answer the person may not save. */
      readonly saveable?: false;
      /** A held question, which the person answers with Yes or No alone (Question 79). */
      readonly yesNo?: true;
      /** The saved answer the draft translates, as the person saved it. */
      readonly original?: { readonly text: string; readonly language: string };
      /** The form's own options for the field, which the person may pick one of. */
      readonly options?: readonly string[];
      /** The person fills the form by hand, so the question waits for no answer. */
      readonly closed?: true;
      /** The files the person sent with the answer. */
      readonly files?: ShownFiles;
    }
  | {
      readonly kind: "ready";
      readonly at: Date;
      readonly filled: number;
      readonly fromProfile: number;
      readonly fromSaved: number;
      readonly answered: number;
      /** The CV attached to the form, when it takes one. */
      readonly file?: NamedCvFile;
      /** Where the app kept its picture of the form as it was handed over: the run and its handoff. */
      readonly picture?: { readonly run: number; readonly handoff: number };
      /** The form waits on this card, so its Review the form is the main action. */
      readonly waits?: true;
      /** Its form was sent, or may have been, so the card only keeps what was filled. */
      readonly sent?: "yes" | "maybe";
      /**
       * Its page is gone with all that was filled. `fills`: a press has the agent fill it again, and
       * `opened`: also on the page that is open again. `filling`: it does, and `queued`: it will.
       * `opens`: only its page opens again, and `stays`: a card about the site comes first.
       * `siteTaken`: the person took back their yes to the site, so they give it again first.
       * `maySent`: the person may have sent it. `over`: a later form took its place, or they said
       * that the site is not the one.
       */
      readonly gone?:
        | "fills"
        | "opened"
        | "filling"
        | "queued"
        | "opens"
        | "stays"
        | "siteTaken"
        | "maySent"
        | "over";
    }
  /** The site a job link's turn asks the person to sign in to, as ApplyCalm's tab names it. */
  | { readonly kind: "signIn"; readonly at: Date; readonly site: string }
  /** ApplyCalm found the posting closed before the person applied, and the agent stopped. */
  | { readonly kind: "closed"; readonly at: Date }
  /**
   * The person's /clear: no later turn is told what was said before it. `wantsWords`: it took the
   * words of a search, which waits for new ones.
   */
  | {
      readonly kind: "cleared";
      readonly at: Date;
      readonly wantsWords?: true;
      /** The number of an "Edit from here", whose line ends what it set aside. */
      readonly rewind?: number;
    }
  /** The agent looked at the person's other applications (ARCHITECTURE §3.6). */
  | ({ readonly kind: "lookedAt"; readonly at: Date } & Looks)
  | SuggestedItem
  | ForkedItem
  | CopyMadeItem
  /** The run holds events a newer build saved that this build can't show, kept as saved. */
  | { readonly kind: "hidden"; readonly at: Date }
  /** A helper the agent asked for a part of its work, from its start (ARCHITECTURE §3.7). */
  | ({ readonly kind: "helper"; readonly at: Date } & HelperRow)
  /** Another agent took the application over: its account, model, effort or speed changed. */
  | {
      readonly kind: "tookOver";
      readonly at: Date;
      readonly from: AgentWords;
      readonly to: AgentWords;
      /** The parts that changed inside one account. Another account's line has none. */
      readonly changed?: readonly AgentPart[];
    }
  /**
   * A file a page of the tab downloaded: the name it was kept under in the application's
   * `downloads` folder, or the page's name for it when it was not kept, with why when a limit
   * stopped it (ARCHITECTURE §4.5).
   */
  | {
      readonly kind: "download";
      readonly at: Date;
      readonly file: string;
      readonly kept: boolean;
      readonly why?: DownloadWhy;
    }
  /** A file of the person's the agent worked without, as ApplyCalm could not open it any more. */
  | { readonly kind: "missingFile"; readonly at: Date; readonly file: string }
  /**
   * The run ended before its work was done, with what Codex `said` of an error it ended on.
   * `retryOff`: Try again would only end the same way with the agent picked now.
   */
  | {
      readonly kind: "ended";
      readonly at: Date;
      readonly reason: RunEnd;
      readonly said?: string;
      readonly retryOff?: true;
      /** The ready card offers to fill the form again, so the end has no Try again of its own. */
      readonly onCard?: true;
      /** The provider the words name, for a run of one with its own command line tool. */
      readonly cli?: CliProvider;
      /** The added Codex account that ran it, if one did. */
      readonly account?: string;
      /** For `usageLimit`: who ran it, and what comes at the reset. */
      readonly limit?: LimitEnd;
    }
  /**
   * A page of `site` sent a form no one pressed to send, and ApplyCalm held it, so the tab is the
   * person's. Send it sends that form once, and `sent` is when (ARCHITECTURE §4.4). `notSent` is
   * when it ended unsent: Hand back or a new turn dropped it, or its page was left or closed.
   * `noAnswer` is when the form Send it let go ended with no answer from the site.
   */
  | {
      readonly kind: "held";
      readonly at: Date;
      readonly site: string;
      /** The id Send it names. */
      readonly form: string;
      readonly sent?: Date;
      readonly notSent?: Date;
      readonly noAnswer?: Date;
      /** It was no application, or the person said that it did not arrive. */
      readonly notApplication?: true;
      /** Another application's turn has the form's tab now, so Send it waits (Next 340). */
      readonly waits?: true;
      /** Another application for the job was sent, and the person has not said to go on. */
      readonly otherSent?: true;
      /** It is not certain that the other one was sent. */
      readonly maybeOther?: true;
      /** The form is gone and its end is not noted yet, so Send it is off, with no reason (Next 344). */
      readonly ending?: true;
    }
  /**
   * `site` said the application the person sent arrived, so it moved to Applied by itself. `back`
   * is the status it had, while it is still Applied by that move.
   */
  | { readonly kind: "applied"; readonly at: Date; readonly site: string; readonly back?: Status }
  /** The person sent a form on `site`. While it `asks`, its line offers Mark as applied, not as the main step once a newer form is `older`. */
  | {
      readonly kind: "maybeSent";
      readonly at: Date;
      readonly site: string;
      readonly asks?: true;
      readonly older?: true;
      /** They said that it did not arrive. */
      readonly notArrived?: true;
    }
  /** The person's Codex sends runs to another provider, and ApplyCalm asks before the first. */
  | {
      readonly kind: "provider";
      readonly at: Date;
      readonly provider: string;
      /** ApplyCalm cannot tell the provider's address, so it asks before every run. */
      readonly eachTime?: true;
    }
  | ApprovalItem
  /** The prepared pack for a job-board-only application (PRD, Journey C1). */
  | {
      readonly kind: "pack";
      readonly at: Date;
      readonly file: string;
      readonly answers: readonly { readonly question: string; readonly answer: string }[];
      readonly note: string;
      /** It was made for a CV the application has no more, so nothing in it can be used. */
      readonly earlier?: true;
    }
  /** The drafted email for an email-only application (PRD, Journey C2). */
  | {
      readonly kind: "emailDraft";
      readonly at: Date;
      readonly to: string;
      readonly subject: string;
      readonly body: string;
      readonly file: string;
      /** It was written for a CV the application has no more, so it opens no email. */
      readonly earlier?: true;
    };

export interface Field {
  readonly name: string;
  readonly value: string;
  readonly kind: "text" | "file" | "long";
}

/** A stand-in for the employer's page. In the product it is a native view, not the app's DOM. */
export interface WebPage {
  readonly language: "en" | "ar";
  readonly company: string;
  readonly heading: string;
  readonly place: string;
  readonly intro?: readonly string[];
  readonly fields: readonly Field[];
  readonly submit?: string;
}

export interface Tab {
  readonly name: string;
  readonly host: string;
  readonly path: string;
}

/** The agent works on an application now, or what one in the waiting line waits for. */
export type AgentNow = "works" | Pick<LineEntry, "why" | "room">;

/** What a row of the Applications list shows. Every application in progress is one too. */
export interface Listed extends Kin {
  readonly id: string;
  readonly role: string;
  readonly company: string;
  /** Left out until the agent reads where the job is. */
  readonly location?: string;
  /** Left out until the agent finds the way to apply. */
  readonly route?: Route;
  readonly status: Status;
  readonly changed: Date;
  readonly waiting?: Waiting;
  readonly agent?: AgentNow;
  /** A helper works on it, which it can do with no turn of the agent. */
  readonly helped?: true;
  /** The agent asked something before it goes on, so it stands still until the answer. */
  readonly agentAsks?: true;
  /** When it came to wait, where nothing else of it changed then: its run ended, or a helper asked. */
  readonly askedAt?: Date;
  /** When ApplyCalm found the job's posting closed (ARCHITECTURE §6.3). */
  readonly postingClosed?: Date;
  /** The day of its follow-up reminder, as 2026-12-31, while the application is Applied. */
  readonly followUpOn?: string;
}

/** Something that happened to an application, as its record keeps it. */
export type RecordEvent =
  | { readonly kind: "saved"; readonly at: Date }
  /** `site` said the application arrived, when it moved to Applied by itself. */
  | { readonly kind: "applied"; readonly at: Date; readonly site?: string }
  | { readonly kind: "moved"; readonly at: Date; readonly to: Status };

/**
 * An application that is not in progress, as its record keeps it: what was sent, the answers
 * given, the job description as it was saved, and what happened (PRD, Journey B step 9).
 */
export interface Kept extends Listed, Relatives {
  /** The employer's site, when the application goes through one. */
  readonly site?: string;
  readonly siteConfirmed: boolean;
  readonly salary?: Money;
  readonly cv?: SentCv;
  readonly answers: readonly { readonly question: string; readonly answer: string }[];
  /** The job description as it was saved, left out while the agent has not read the job. */
  readonly job?: { readonly language: "en" | "ar"; readonly text: readonly string[] };
  readonly events: readonly RecordEvent[];
  /** The agents that worked on it, each with its helpers, left out where none asked a helper. */
  readonly workers?: readonly {
    readonly agent: AgentWords;
    readonly helpers: readonly HelperRow[];
  }[];
  /** How many minutes the person was active in it, left out when less than one. */
  readonly activeMinutes?: number;
}

export interface Application extends Kin, Relatives {
  readonly id: string;
  readonly role: string;
  readonly company: string;
  /** The employer's site, once the agent found it. */
  readonly site?: string;
  readonly siteConfirmed: boolean;
  /** Left out until the agent finds the way to apply. */
  readonly route?: Route;
  readonly status: Status;
  readonly changed: Date;
  readonly waiting?: Waiting;
  readonly agentAsks?: true;
  /** When it came to wait, where nothing else of it changed then: its run ended, or a helper asked. */
  readonly askedAt?: Date;
  /** A helper works on it, which it can do with no turn of the agent. */
  readonly helped?: true;
  readonly deadline?: Date;
  readonly salary?: Money;
  /** Left out until the agent reads where the job is. */
  readonly location?: string;
  readonly cv?: UsedCv;
  readonly postingClosed?: Date;
  readonly agentDriving: boolean;
  /** The agent drives the tab only to read, as before it fills any form. */
  readonly agentReads?: true;
  /** The person has the tab the agent was filling, and Hand back lets the agent go on. */
  readonly handBack?: true;
  /** At least one turn of this application ran with the person's own Codex setup (§3.3). */
  readonly ownSetup?: true;
  readonly tabs: readonly Tab[];
  /** The tab on show, by its place in `tabs`: the first when left out. */
  readonly shownTab?: number;
  /** Left out before the tab opens any page. */
  readonly page?: WebPage;
  readonly feed: readonly FeedItem[];
}

export type { CvUse, Entry, Job, Profile } from "../../shared/profile.ts";

/** A line of a CV as it prints, and the profile entry it comes from. */
export interface CvSheetLine {
  readonly entry: string;
  readonly text: string;
}

/** A CV as the fit card offers it: its name, language and title. */
export type FitCv = Pick<Cv, "id" | "name" | "headline"> & {
  readonly language: string;
  /** The person removed it since. The application still names it, so its card can. */
  readonly removed?: true | undefined;
};

/** One of the person's CVs, built on the one profile (ARCHITECTURE §6.2). */
export interface Cv {
  readonly id: string;
  readonly name: string;
  readonly language: "en" | "ar";
  /** The headline under the person's name: the CV's title (ARCHITECTURE §6.2). */
  readonly headline: string;
  readonly summary: string;
  /** The profile entries it shows, in its order, under its own headings. */
  readonly sections: readonly {
    readonly heading: string;
    readonly lines: readonly CvSheetLine[];
  }[];
  readonly lastUsed: Date;
}
