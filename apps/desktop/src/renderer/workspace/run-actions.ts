// What the live run's buttons do. The preview's drawings give none, so their buttons do nothing.
import { createContext, useContext } from "react";
import type { ApprovalGiven } from "../../shared/approval-answer.ts";
import type { AskedSite } from "../../shared/asked-site.ts";
import type { JobView, NamedAgent, SiteAnswer } from "../../shared/job.ts";
import type { OpenEmailResult } from "../../shared/open-email.ts";
import type { QueuedMessage } from "../../shared/job-queued.ts";
import type { AskedAgain, FormWay } from "../../shared/form-asks.ts";
import type { FormPress } from "../../shared/sent-form.ts";
import { linkOnly } from "../../shared/shown-agent.ts";
import { pageWaits } from "./live-fill.ts";
import type { Status } from "../preview/model.ts";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import type { Preview, SentPicture } from "./attachment-preview.ts";
import type { ForkActions } from "./fork-actions.ts";
import type { AttachmentBlock, DraftAttachment } from "./picture-draft.ts";
import type { RewindOff } from "./use-rewind.ts";

export interface RunActions {
  /** The person's answer on the site card, about the host and the ask it showed. */
  readonly answerSite: (answer: Omit<SiteAnswer, "application">) => void;
  /** Opens the page the site card asks about in a tab of its own. False when it did not open. */
  readonly openAskedSite?: (card: Omit<AskedSite, "application">) => Promise<boolean>;
  /** Try again would start no turn, so a run's end neither offers it nor tells the person to press it. */
  readonly retryOff?: boolean;
  /** The card stands on a page without its feed and message box, so it names no button of theirs. */
  readonly away?: boolean;
  /** Hand back is not offered, so a run the person took over does not tell them to press it. */
  readonly handBackOff?: boolean;
  /** The agent picked now can't do this job, so Try again waits for another one. */
  readonly agentWanted?: boolean;
  readonly searchModel?: string | null;
  readonly tryAgain: () => void;
  /** The person sends the run to the provider their Codex names (ARCHITECTURE §3.3). */
  readonly sendToProvider: () => void;
  /** Tailor and fill on the fit card, with the CV the person kept. */
  readonly chooseCv: (cv: string, language: string) => void;
  /** Skip on the fit card. */
  readonly skip: () => void;
  /**
   * The person's answer on question card `number`, saved for later applications when asked, with
   * the files attached to it. It gives why the files were refused, and fails when the answer was
   * not kept.
   */
  readonly answerQuestion: (
    number: number,
    text: string,
    save: boolean,
    files: readonly DraftAttachment[],
  ) => Promise<PictureRefusal | undefined>;
  readonly leaveBlank: (number: number) => Promise<void>;
  /** Whether an answer takes files, or why the application takes none yet. */
  readonly attach?: "on" | AttachmentBlock;
  /** Opens the preview of a file of a draft. */
  readonly openPreview?: (file: Preview) => void;
  /** The person's Yes or No on held question card `number` (Question 79). */
  readonly answerChoice: (number: number, choice: "yes" | "no", save: boolean) => Promise<void>;
  /**
   * The person's answer to what the agent asks before it acts. It fails when it was not taken, and
   * answers no for a request that waited no more, as its agent ended before the answer came.
   */
  readonly answerApproval?: (given: ApprovalGiven) => Promise<boolean>;
  /** The person's Mark as applied or "Move to". */
  readonly move: (status: Status) => void;
  /**
   * Review the form on the ready card: the form's tab comes on show and takes the keys. Gives
   * false when the first tab holds no form of this application, as after the app started again.
   */
  readonly reviewForm: () => Promise<boolean>;
  /** Opens the page of a form the browser holds no more. */
  readonly openForm: () => Promise<FormPress>;
  /** Has the agent fill that form again. It fails when no fill is due. */
  readonly fillAgain: () => Promise<FormPress>;
  /** Asks again about the form's site, whose yes the person took back. `way` goes on after it. */
  readonly askSiteAgain: (way?: FormWay) => Promise<AskedAgain>;
  /** Keeps that the form the person may have sent did not arrive. */
  readonly notArrived: () => Promise<void>;
  /** Stop on helper `helper` alone. It fails when the helper was not stopped. */
  readonly stopHelper?: (helper: number) => Promise<void>;
  /** The person's yes or no to a helper that would tell a new provider. It fails when not kept. */
  readonly answerHelper?: (helper: number, allow: boolean) => Promise<void>;
  readonly openSearchLink?: (link: string) => Promise<boolean>;
  /** Send it on the line of the form `form` the guard held (ARCHITECTURE §4.4). */
  readonly sendHeldForm: (form: string) => void;
  /** What the CV card does with the CV of a fork. */
  readonly fork?: ForkActions;
  /** Reveals the saved tailored CV file in the system file manager. */
  readonly showCvFile?: () => Promise<void>;
  /** Opens the saved email draft in the person's own mail app. */
  readonly openEmailDraft?: () => Promise<OpenEmailResult>;
  /** Takes back a message no turn has read yet, and gives whether it still was queued. */
  readonly removeQueued?: (of: Omit<QueuedMessage, "application">) => Promise<boolean>;
  /**
   * Sends a queued message into the turn at work, and gives whether one took it on. There is none
   * while no turn takes words.
   */
  readonly steerQueued?: (of: Omit<QueuedMessage, "application">) => Promise<boolean>;
  /**
   * "Edit from here": sets a message aside with all after it, and gives whether it did. `off` says
   * why it can't now. There is none while the message box is off.
   */
  readonly rewind?: {
    readonly off: RewindOff | undefined;
    readonly to: (of: Omit<QueuedMessage, "application">) => Promise<boolean>;
  };
  /** What the end at a usage limit offers until the limit resets (shared/limits.ts). */
  readonly limits?: {
    readonly application: string;
    /** The person's yes to go on by itself at the reset that `run` named. False when nothing waits. */
    readonly wait: (run: number) => Promise<boolean>;
    readonly callOff: () => Promise<void>;
    /** Goes on after `run` with `fallback` as the agent. False when Settings names another. */
    readonly goOnWith: (run: number, fallback: NamedAgent) => Promise<boolean>;
    /** Opens the page of ChatGPT where the person stops the training on what Codex sends. */
    readonly openDataControls: () => Promise<void>;
    /** Snoozes until a time, or no more. `before` is the snooze that stood there, for its undo. */
    readonly snooze: (until: Date | null, before: string | null) => Promise<void>;
  };
  readonly documentText?: (id: number, copy?: string) => Promise<string | null>;
  /** Picture `id` of a message, as an address the feed draws, or null when its file is gone. */
  readonly picture?: (id: number) => Promise<string | null>;
  /** Opens the preview of a message's pictures on the one at `at`. */
  readonly openPictures?: (sent: readonly SentPicture[], at: number) => void;
  /** The picture of the form run `run` handed over at its handoff `handoff`, or null when none is kept. */
  readonly formPicture?: (run: number, handoff: number) => Promise<string | null>;
}

/** Some agents can't search for a job with no link. */
const needsLink = (view: JobView): boolean =>
  linkOnly(view.agent) && view.application.sourceUrl === null;

/**
 * Whether Try again would start no turn: the main process starts none while no turn is due, and the
 * agent may need a link the job has not. While the page waits for the person, as at a sign-in,
 * only their Hand back goes on, so an earlier run's Try again can't take the tab from them.
 */
export const retryOffFor = (view: JobView): boolean =>
  !view.turnDue || pageWaits(view) || needsLink(view);

/** Whether another agent is all Try again waits for. */
export const agentWantedFor = (view: JobView): boolean =>
  view.turnDue && !pageWaits(view) && needsLink(view);

export const RunActionsContext = createContext<RunActions | undefined>(undefined);

export const useRunActions = () => useContext(RunActionsContext);
