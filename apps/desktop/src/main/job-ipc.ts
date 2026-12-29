// The IPC handlers of the run a job link or a company and role starts. Each parses what the page sends before it is used
// (rule 26), and the page names an application only by its id.
import { archiveUndone, moved, requestOrder } from "./job-request-order.ts";
import { agentPicks, withOffers } from "./job-agent.ts";
import { pickStepMode } from "./job-step-mode.ts";
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { ApplicationNotFound, sourceUrlOf } from "@applycalm/core/applications";
import { waitsForHandBack } from "@applycalm/core/fill";
import { dueByAnswers, NoFitProposed } from "@applycalm/core/fit";
import type { Written } from "@applycalm/core/message-fields";
import { lastQueued } from "@applycalm/core/message-steer";
import { keepMessageStarts, startsOnMessage } from "@applycalm/core/messages";
import { needsHandBack } from "@applycalm/core/page-waits";
import { AskChanged, NoSiteAsked } from "@applycalm/core/runs";
import type { TabState } from "@applycalm/browser-engine/tab";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { type BrowserWindow, clipboard, shell, type WebContents } from "electron";
import { Schema } from "effect";
import { ApprovalAnswerSchema, StepModePickSchema } from "../shared/approval-answer.ts";
import { AskedApplicationsSchema } from "../shared/asked-questions.ts";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type AgentMessage,
  AgentMessageSchema,
  AgentPickSchema,
  ApplicationIdSchema,
  type CvChoice,
  CvChoiceSchema,
  HeldSendSchema,
  QuestionAnswerSchema,
  RetrySchema,
  type SiteAnswer,
  SiteAnswerSchema,
} from "../shared/job.ts";
import { NewAgentPickSchema } from "../shared/new-agent.ts";
import { StopJobSchema } from "../shared/stop-job.ts";
import { QueuedEditSchema, QueuedMessageSchema } from "../shared/job-queued.ts";
import { SaveTabJobSchema, StartJobSchema } from "../shared/shown-agent.ts";
import { searchNumber } from "../shared/searches.ts";
import {
  DocumentAskSchema,
  FormPictureAskSchema,
  PictureAskSchema,
  PicturedAnswerSchema,
  PicturedMessageSchema,
} from "../shared/job-pictures.ts";
import { givenAnswer } from "./answer-words.ts";
import { askedOf } from "./asked-questions.ts";
import { type Asker, checkStill, queueOf, THE_PAGE } from "./asker.ts";
import { askedBy } from "./fill-control.ts";
import { MoveSchema } from "../shared/record.ts";
import type { ToolKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { recordOf } from "./applications-view.ts";
import type { CopiesApplication } from "./browser-profiles.ts";
import { handovers } from "./command/handover.ts";
import type { TailoredFiles } from "./cv-approve.ts";
import type { HeldLines } from "./held-lines.ts";
import { sentIt } from "./held-send.ts";
import { serveForks } from "./fork-ipc.ts";
import { serveHelpers } from "./helper-ipc.ts";
import { handle, handlePhone } from "./ipc.ts";
import type { FormPages } from "./form-page-ipc.ts";
import { afterSiteAnswer, serveGoneForm } from "./gone-form-ipc.ts";
import { handedBack } from "./job-hand-back.ts";
import { serveLine } from "./line-ipc.ts";
import { reported } from "./job-line.ts";
import { keepAnswer, type Reply } from "./job-answer.ts";
import { serveSavedCv, serveTailored } from "./job-cv-ipc.ts";
import { jobDocument } from "./job-document.ts";
import { openEmailDraft } from "./job-pack.ts";
import { formPictureAddress, keptThen, pictureAddress } from "./job-pictures.ts";
import { serveAside } from "./job-aside-ipc.ts";
import { editQueued, removeQueued } from "./job-queued.ts";
import type { Current, JobRuns } from "./job-run.ts";
import { startShown } from "./job-start.ts";
import { jobView } from "./job-view.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { jobTurnOf } from "./job-next.ts";
import { phoneCalls, START_LINK } from "./phone-calls.ts";
import { leavingTab, phoneTries, tabNow } from "./phone-retry.ts";
import { LinkSent, phoneStarts } from "./phone-start.ts";
import type { PostingWatch } from "./posting-watch.ts";
import { yesTo } from "./provider-answer.ts";
import { untilOver, workOf } from "./under-way.ts";
import { serveRecordings } from "./recordings-ipc.ts";
import type { RunAgent } from "./run-agent.ts";
import { saveTabJob } from "./save-tab-job.ts";
import { chosenFallback, type StandIns } from "./stand-in.ts";
import { serveSearches } from "./searches-ipc.ts";
import type { DefaultServices } from "./default-agent.ts";
import { serveMentions } from "./mention-ipc.ts";
import { serveSideChat } from "./side-chat-ipc.ts";
import { serveStash } from "./stash-ipc.ts";
import { storedJob } from "./stored-job.ts";
import { type OffersModels, serveTwoModels } from "./two-model-ipc.ts";
import type { Workspace } from "./workspace.ts";

export interface JobServices
  extends Pick<StandIns, "signedInSince" | "heard" | "providers">, OffersModels, FormPages {
  readonly editSettings: DefaultServices["editSettings"];
  readonly directModels: ReadonlyMap<ToolKey, ReadonlyMap<string, readonly string[] | undefined>>;
  readonly cliListed: (model: string, account: string | null) => boolean;
  readonly cliLevels: (model: string, account: string | null) => readonly string[] | undefined;
  readonly piLevels: (account: string | null) => ReadonlyMap<string, readonly string[]> | undefined;
  /** Actions without a reply on the page report failures through the main window's notice. */
  readonly actionFailed: (error: unknown) => void;
  readonly runs: JobRuns;
  /** Makes a copy of an application, in the browser profile of that one (browser-profiles.ts). */
  readonly copies: CopiesApplication;
  /** Asks about the posting of an application the person opens (ARCHITECTURE §6.3). */
  readonly watch: PostingWatch;
  readonly workspace: Workspace;
  /** The playbooks the app ships, which know the address of a form on Ashby. */
  readonly playbooks: readonly Playbook[];
  /** The agent a turn of an application runs with: its pick, or Settings' while it has none. */
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  readonly settings: () => Settings;
  /**
   * Where the tailored CV's files go, and what prints them. `drawing` is the folder of the hidden
   * page that draws a PDF for a phone.
   */
  readonly files: TailoredFiles & { readonly drawing: string };
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** The tab the agent's turns drive. */
  readonly tab: () => WebContents;
  /** The shown tab's latest state, for Save this job (PRD, Journey B step 1). */
  readonly currentTab: () => TabState | null;
  /** The application whose Workspace is open, which that tab's page is of. */
  readonly openJob: () => number | undefined;
  /** The lines of the forms the guard held, with Send it (ARCHITECTURE §4.4). */
  readonly held: HeldLines;
  /** Writes the active time counted so far, before the record tells it, and reports a failure. */
  readonly counted: () => Promise<void>;
}

/** The job link of application `id`, and the last site the person was asked about. */
async function linkOf({ workspace }: JobServices, id: number) {
  const { application, runs } = await workspace(storedJob(id));
  if (application.sourceUrl === null) throw new ApplicationNotFound({ id });
  const asked = runs.flatMap((run) => run.events).findLast((event) => event.kind === "site");
  return { link: application.sourceUrl, asked: asked?.kind === "site" ? asked : undefined };
}

/**
 * Runs the turn application `id` is due, as Try again does (job-next.ts). One started from words
 * has no link until its search finds one.
 */
async function again(
  services: JobServices,
  retry: typeof RetrySchema.Type,
  asked: Current,
  asker: Asker,
): Promise<void> {
  const id = Number(retry.application);
  const current =
    asker === THE_PAGE ? asked : await phoneTries(services, await jobView(services, id), asked);
  const { application, picked } = await services.workspace(storedJob(id));
  // The account as it is at the press, since Settings can name another while the turn waits.
  const searchAccount = services.agentOf(picked).account;
  const recipient = { searchModel: retry.searchModel, searchAccount };
  const confirmed = application.sourceUrl === null ? { recipient } : undefined;
  if (current())
    services.runs.goOn(id, application.sourceUrl, confirmed, current).catch(services.actionFailed);
}

/**
 * The turn the person's word made due, as `again` starts it, unless a turn of the application is
 * at work as it would start, so two words sent at once start one turn (council on #212). It counts
 * as going on from here, so an approval sent right after waits for it.
 */
function againUnlessAtWork(services: JobServices, id: number, current: Current): void {
  services.runs
    .goOnUnlessAtWork(id, services.workspace(sourceUrlOf(id)), current)
    .catch(services.actionFailed);
}

export type Ordered = ReturnType<typeof requestOrder>["ordered"];

/**
 * What follows a message the person wrote to the agent, once it is kept. While no turn works, the
 * turn the application is due starts and reads it, as Try again does. A fill starts nothing, since
 * the tab is the person's until their Hand back (ARCHITECTURE §4.3), and while a card waits on the person no turn is due:
 * the next turn reads the message then (Questions 19). A search starts nothing either: it reads
 * the starting words alone, and the person's Try again repeats it (owner, 2026-12-08). Only a
 * search that never began starts, as after a quit before it, since no Try again shows then.
 */
function afterMessage(services: JobServices, id: number, current: Current): Promise<void> {
  services.changed(id);
  if (!current() || services.runs.working(id)) return Promise.resolve();
  const link = async () =>
    (await services.workspace(startsOnMessage(id)))
      ? services.workspace(sourceUrlOf(id))
      : undefined;
  return services.runs.goOnUnlessAtWork(id, link(), current);
}

/**
 * Keeps a message from the box, and answers once it is kept: the turn it starts by `afterMessage`'s
 * rule goes on after the answer, as a message's pictures do, so a failure there is not the send's.
 */
async function messaged(
  services: JobServices,
  { application, text, steer, fields, mentions, handed }: AgentMessage & Pick<Written, "handed">,
  current: Current,
) {
  const id = Number(application);
  const starts = await services.workspace(
    keepMessageStarts(id, { text, fields, mentions, handed }),
  );
  services.changed(id);
  if (starts && current() && !services.runs.working(id)) againUnlessAtWork(services, id, current);
  if (steer !== true) return;
  const queued = await services.workspace(lastQueued(id, text));
  if (queued !== undefined) services.runs.steer(id, queued);
}

function serveMessages(window: BrowserWindow, services: JobServices, ordered: Ordered): void {
  const said = (message: AgentMessage) =>
    ordered(message.application, (current) => messaged(services, message, current));
  handle(window, CHANNELS.sendJobMessage, AgentMessageSchema, said);
  // A message from the command line tool goes the same way, and a failure of it shows here. One
  // whose turn comes after the tool said that it did not arrive is not kept.
  handovers.serve(({ application, text, handed }, inTime) => {
    const keeping = ordered(application, async (current) => {
      if (inTime()) await messaged(services, { application, text, handed }, current);
    });
    untilOver(workOf(CHANNELS.sendJobMessage), keeping).catch(services.actionFailed);
  });
  // A message whose pictures are refused is no message at all, and nothing follows it.
  handle(window, CHANNELS.sendJobPictures, PicturedMessageSchema, (message) =>
    ordered(message.application, (current) =>
      keptThen(services.workspace, services.files.folder, message, (id) =>
        afterMessage(services, id, current),
      ),
    ),
  );
  handle(window, CHANNELS.editJobMessage, QueuedEditSchema, (edit) => editQueued(services, edit));
  handle(window, CHANNELS.removeJobMessage, QueuedMessageSchema, (of) =>
    removeQueued(services, of),
  );
  handle(window, CHANNELS.steerJobMessage, QueuedMessageSchema, ({ application, ...of }) =>
    services.runs.steer(Number(application), of),
  );
  serveAside(window, services, ordered);
  handle(window, CHANNELS.jobDocument, DocumentAskSchema, (ask) =>
    jobDocument(services.workspace, services.files.folder, ask, (text) =>
      clipboard.writeText(text),
    ),
  );
  // A picture goes to the app's own page alone, and only one of the application it names.
  handle(window, CHANNELS.jobPicture, PictureAskSchema, (ask) =>
    pictureAddress(services.workspace, services.files.folder, ask),
  );
  handle(window, CHANNELS.formPicture, FormPictureAskSchema, (ask) =>
    formPictureAddress(services.files.folder, ask),
  );
}

/**
 * Save the answer even when the person took the tab. If the asking turn is still working,
 * it decides whether the last answer can start another fill.
 */
async function answeredQuestion(
  services: JobServices,
  answering: OneAtATime,
  reply: Reply,
  current: Current,
) {
  const id = Number(reply.application);
  const kept = await keepAnswer(services, answering, reply);
  if (kept.kept) await goesOnFilling(services, id, current);
  return kept;
}

/**
 * Goes on with the fill whose card or question the person answered, unless its tab is theirs. After
 * a no to a frame's card the rest may be ready, and a message alone takes no tab back.
 */
async function goesOnFilling(services: JobServices, id: number, current: Current) {
  if (!current()) return;
  if (services.runs.working(id)) return services.runs.answeredAtWork(id, current);
  // A handoff or takeover still counts when the person reopens the app to answer.
  const { application, runs } = await services.workspace(storedJob(id));
  if (needsHandBack(runs.at(-1)) || (await services.workspace(dueByAnswers(id))) === "none") return;
  if (current()) void services.runs.goOnUnlessAtWork(id, application.sourceUrl, current);
}

/**
 * Keeps the person's answer. A yes goes on to the turn that is due, the fit turn, unless a turn is
 * at work: that one goes on to it when it ends well. A no to a job board goes on the same way, to
 * the CV of the pack the person sends. After "Not this site" the agent looks again (ARCHITECTURE §5).
 * An answer about a frame of the form's page goes on with the fill, as a question's does. A site
 * the person says is no portal, where the agent gave them the tab, waits for their Hand back, and
 * so does the job board's card that can follow. One they filled by hand until then does not. A yes
 * asked for again starts nothing here: `afterSiteAnswer` goes on with the press that asked for it.
 */
async function answer(
  services: JobServices,
  { application, ...given }: SiteAnswer,
  current: Current,
  asker: Asker,
) {
  const id = Number(application);
  const { link, asked } = await linkOf(services, id);
  checkStill(asker);
  await services.runs.answerSite(id, given);
  if (asked?.again && given.confirmed) return;
  if (asked?.framed === true && !given.change) return goesOnFilling(services, id, current);
  if (asked?.board && given.confirmed && !given.change)
    if (await services.workspace(waitsForHandBack(id))) return;
  if (given.change || given.confirmed || asked?.board === true) {
    const now = leavingTab(services, id, askedBy(asker, services.runs.stillCurrent(id)));
    if (!services.runs.working(id)) void services.runs.goOn(id, link, undefined, now);
  } else if (asked !== undefined) {
    const { workspace, changed } = services;
    const told = { workspace, changed, appLanguage: () => services.settings().language };
    const turn = jobTurnOf(told, id, link);
    const { still: allowed, phone } = asker;
    void services.runs.turnThenFit({ application: id, link, turn, allowed, phone });
  }
}

/**
 * Keeps the person's Tailor and fill, then tailors the CV, unless a turn is at work: the fit turn
 * goes on to tailoring when it ends well.
 */
async function tailorAndFill(
  services: JobServices,
  { application, cv, language }: CvChoice,
  current: Current,
) {
  const id = Number(application);
  const link = await services.workspace(sourceUrlOf(id));
  if (link === null) throw new ApplicationNotFound({ id });
  if (!current()) return;
  await services.runs.chooseCv(id, Number(cv), language);
  if (!services.runs.working(id)) void services.runs.goOnUnlessAtWork(id, link, current);
}

function serveRecord(window: BrowserWindow, services: JobServices): void {
  handle(window, CHANNELS.moveApplication, MoveSchema, (move, asker) =>
    moved(services, services.runs.moves, move, asker).catch((error: unknown) => {
      // The row menu names the job even after the person opens a different one.
      if (move.fromRow && move.status === "archived") throw error;
      asker.failed(services.actionFailed)(error);
      return false;
    }),
  );
  handle(window, CHANNELS.undoArchive, ApplicationIdSchema, (id) => archiveUndone(services, id));
  handle(window, CHANNELS.getJob, ApplicationIdSchema, (id) => jobView(services, Number(id)));
  handle(window, CHANNELS.getBrowserActivity, Schema.Undefined, services.runs.browserActivity);
  handle(window, CHANNELS.getJobActivity, ApplicationIdSchema, (id) =>
    services.runs.activity(Number(id)),
  );
  handle(window, CHANNELS.getRecord, ApplicationIdSchema, (id) =>
    services.counted().then(() => services.workspace(recordOf(services.files.folder, Number(id)))),
  );
  handle(window, CHANNELS.checkPosting, ApplicationIdSchema, (id) =>
    services.watch.opened(Number(id)).catch(services.actionFailed),
  );
  serveSavedCv(window, services);
  handle(window, CHANNELS.openEmailDraft, ApplicationIdSchema, (id) =>
    openEmailDraft(
      services.workspace,
      Number(id),
      (url) => shell.openExternal(url),
      (text) => clipboard.writeText(text),
    ),
  );
}

function serveJobActions(window: BrowserWindow, services: JobServices, ordered: Ordered): void {
  const { runs } = services;
  // A press can reach main after an earlier answer closed or replaced the card.
  const cardFailed = (application: string) => (error: unknown) => {
    if (
      error instanceof NoFitProposed ||
      error instanceof NoSiteAsked ||
      error instanceof AskChanged
    )
      services.changed(Number(application));
    else services.actionFailed(error);
  };
  handle(window, CHANNELS.chooseCv, CvChoiceSchema, (choice, asker) =>
    ordered(choice.application, (current) => tailorAndFill(services, choice, current), asker).catch(
      asker.failed(cardFailed(choice.application)),
    ),
  );
  handle(window, CHANNELS.handBack, ApplicationIdSchema, (id, asker) =>
    handedBack(services, id, ordered, asker).catch(asker.failed(services.actionFailed)),
  );
  handle(window, CHANNELS.sendHeldForm, HeldSendSchema, (send, asker) =>
    sentIt(services, send, asker).catch(asker.failed(services.actionFailed)),
  );
  handle(window, CHANNELS.tryJobAgain, RetrySchema, (retry, asker) =>
    ordered(retry.application, (current) => again(services, retry, current, asker), asker).catch(
      asker.failed(services.actionFailed),
    ),
  );
  handle(window, CHANNELS.confirmJobProvider, ApplicationIdSchema, (id) =>
    runs
      .answerProvider(Number(id), (ask) =>
        ordered(id, async (current) => {
          const { application, picked } = await services.workspace(storedJob(Number(id)));
          const confirmed = await yesTo(ask, services.agentOf(picked), services.settings());
          const link = application.sourceUrl;
          return confirmed && current() ? { link, confirmed, current } : undefined;
        }),
      )
      .catch(services.actionFailed),
  );
  const picks = agentPicks(services);
  handle(window, CHANNELS.pickJobAgent, AgentPickSchema, picks.inApplication);
  handle(window, CHANNELS.pickNewAgent, NewAgentPickSchema, picks.forNew);
  handle(window, CHANNELS.pickStepMode, StepModePickSchema, (pick) =>
    pickStepMode(services, pick).catch(services.actionFailed),
  );
  handle(window, CHANNELS.answerSite, SiteAnswerSchema, (given, asker) =>
    ordered(given.application, (current) => answer(services, given, current, asker), asker)
      .then(() => afterSiteAnswer(services, given, ordered, asker))
      .catch(asker.failed(cardFailed(given.application))),
  );
  handle(window, CHANNELS.skipJob, ApplicationIdSchema, (id, asker) =>
    runs.skip(Number(id)).catch(asker.failed(cardFailed(id))),
  );
}

/** Serves the runs of every application, each turn of which tells the page when its feed changes. */
export function serveJobs(window: BrowserWindow, services: JobServices): void {
  const { runs } = services;
  const [answering, savingTab] = [oneAtATime(), oneAtATime()];
  const { ordered, stop } = requestOrder(runs, runs.moves);
  phoneCalls.serveTab((application) => ({
    ...tabNow(services, application),
    tabOf: services.held.tabOf,
  }));
  const named = withOffers(services);
  handle(window, CHANNELS.startJob, StartJobSchema, (job) => startShown(named, job));
  const { workspace } = services;
  handlePhone(START_LINK, LinkSent, phoneStarts({ workspace, start: runs.start }));
  const saving = { ...services, busy: runs.anyWorking, start: runs.start };
  handle(window, CHANNELS.saveTabJob, SaveTabJobSchema, (job) =>
    savingTab.inTurn(async () =>
      saveTabJob(saving, searchNumber(job.search), await chosenFallback(named, job)),
    ),
  );
  handle(window, CHANNELS.stopJob, StopJobSchema, stop);
  serveHelpers(window, services);
  serveRecordings(window, services.files.folder, services.actionFailed);
  serveSideChat(window, services);
  handle(window, CHANNELS.answerApproval, ApprovalAnswerSchema, ({ application, ...given }) =>
    runs.answerApproval(Number(application), given),
  );
  // No one sees what an agent asks once the page that shows it is gone, so it hears a no.
  window.webContents.on("render-process-gone", runs.pageGone);
  window.once("closed", runs.pageGone);
  serveJobActions(window, services, ordered);
  serveGoneForm(window, services, ordered);
  const goesOn = (id: number, current: Current) => againUnlessAtWork(services, id, current);
  serveTailored(window, services, ordered, goesOn);
  serveForks(window, services, ordered, goesOn);
  serveTwoModels(window, services, ordered, goesOn);
  const answered = (given: Reply, asker: Asker) =>
    ordered(
      given.application,
      (current) => answeredQuestion(services, queueOf(answering, asker), given, current),
      asker,
    );
  handle(window, CHANNELS.getAskedQuestions, AskedApplicationsSchema, (applications) =>
    askedOf(workspace, applications),
  );
  handle(window, CHANNELS.answerQuestion, QuestionAnswerSchema, (reply, asker) =>
    answered({ application: reply.application, ...givenAnswer(reply) }, asker),
  );
  handle(window, CHANNELS.answerQuestionPictures, PicturedAnswerSchema, answered);
  serveMessages(window, services, ordered);
  serveRecord(window, services);
  serveSearches(window, services);
  serveStash(window, services);
  serveMentions(window, services);
  if (runs.line !== undefined) serveLine(window, reported(runs.line, services.actionFailed));
}
