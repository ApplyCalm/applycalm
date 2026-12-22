// The IPC handlers of the run a job link or a company and role starts. Each parses what the page sends before it is used
// (rule 26), and the page names an application only by its id.
import { moved, requestOrder } from "./job-request-order.ts";
import { pickAgent } from "./job-agent.ts";
import { type AgentChoice, agentChoiceOf } from "@applycalm/core/agent-choices";
import { ApplicationNotFound, listApplications } from "@applycalm/core/applications";
import { shownMessages, takesPictures } from "@applycalm/core/attachments";
import { handBack } from "@applycalm/core/fill";
import { keptFormPictures } from "@applycalm/core/form-pictures";
import { listCvs } from "@applycalm/core/cvs";
import { dueTurn, jobFit, languageGoingOut, NoFitProposed } from "@applycalm/core/fit";
import { keepMessageStarts, startsOnMessage } from "@applycalm/core/messages";
import { answerQuestion, needsHandBack } from "@applycalm/core/questions";
import { AskChanged, NoSiteAsked, runsOf } from "@applycalm/core/runs";
import { keepAnswersFile } from "@applycalm/core/tracking";
import { dropForms } from "@applycalm/browser-engine/held";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import type { TabState } from "@applycalm/browser-engine/tab";
import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { type BrowserWindow, clipboard, shell, type WebContents } from "electron";
import { Effect, Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type AgentMessage,
  AgentMessageSchema,
  AgentPickSchema,
  ApplicationIdSchema,
  CvApprovalSchema,
  type CvChoice,
  CvChoiceSchema,
  HeldSendSchema,
  type JobView,
  type QuestionAnswer,
  QuestionAnswerSchema,
  RetrySchema,
  type SiteAnswer,
  SentLinkSchema,
  SiteAnswerSchema,
  type StartJobResult,
  StopJobSchema,
} from "../shared/job.ts";
import {
  DocumentAskSchema,
  FormPictureAskSchema,
  PictureAskSchema,
  PicturedMessageSchema,
} from "../shared/job-pictures.ts";
import { givenAnswer } from "./answer-words.ts";
import { MoveSchema } from "../shared/record.ts";
import type { Settings } from "../shared/settings.ts";
import { listedOf, recordOf } from "./applications-view.ts";
import { withAshbyMarked } from "./ashby-form.ts";
import { approveCv, type TailoredFiles, tailoredView } from "./cv-approve.ts";
import { savedPdf, savedPrint, showCvFile } from "./cv-saved.ts";
import type { HeldLines } from "./held-lines.ts";
import { handle } from "./ipc.ts";
import { jobDocument } from "./job-document.ts";
import { openEmailDraft } from "./job-pack.ts";
import { formPictureAddress, keptThen, pictureAddress } from "./job-pictures.ts";
import type { Current, JobRuns } from "./job-run.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { jobTurnOf, notePausedApproval } from "./job-next.ts";
import type { PostingWatch } from "./posting-watch.ts";
import { confirmAsk, harnessOf, shownAgent, type RunAgent } from "./run-agent.ts";
import { saveTabJob } from "./save-tab-job.ts";
import type { Workspace } from "./workspace.ts";

export interface JobServices {
  readonly directModels: { readonly ids?: ReadonlySet<string> };
  readonly cliListed: (model: string) => boolean;
  readonly piLevels: () => ReadonlyMap<string, readonly string[]> | undefined;
  /** Actions without a reply on the page report failures through the main window's notice. */
  readonly actionFailed: (error: unknown) => void;
  readonly runs: JobRuns;
  /** Asks about the posting of an application the person opens (ARCHITECTURE §6.3). */
  readonly watch: PostingWatch;
  readonly workspace: Workspace;
  /** The playbooks the app ships, which know the address of a form on Ashby. */
  readonly playbooks: readonly Playbook[];
  /** The agent a turn of an application runs with: its pick, or Settings' while it has none. */
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  readonly settings: () => Settings;
  /** Where the tailored CV's files go, and what prints them. */
  readonly files: TailoredFiles;
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** The tab the agent's turns drive. */
  readonly tab: () => WebContents;
  /** The shown tab's latest state, for Save this job (PRD, Journey B step 1). */
  readonly currentTab: () => TabState | null;
  /** The lines of the forms the guard held, with Send it (ARCHITECTURE §4.4). */
  readonly held: HeldLines;
}

/** The application `id` as stored, and its runs, the first first. */
const storedJob = (id: number) =>
  Effect.gen(function* () {
    const found = (yield* listApplications).find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const cvs = (yield* listCvs).map(({ id: cv, name, language, title }) => ({
      id: String(cv),
      name,
      language,
      title,
    }));
    const due = yield* dueTurn(id);
    const messages = yield* shownMessages(id);
    const picked = yield* agentChoiceOf(id);
    return {
      application: found,
      runs: yield* runsOf(id),
      fit: yield* jobFit(id),
      cvs,
      due,
      messages,
      takesPictures: yield* takesPictures(id),
      picked,
    };
  });

async function jobView(services: JobServices, id: number): Promise<JobView> {
  const { runs, workspace, files, held } = services;
  // Read between the held notes' writes, so its notes agree with the forms open and waiting.
  const { stored, heldOpen, heldWaiting } = await held.betweenNotes(async () => {
    const read = await workspace(storedJob(id));
    return { stored: read, heldOpen: held.open(id), heldWaiting: held.waiting(id) };
  });
  const agent = shownAgent(services.agentOf(stored.picked));
  // A job an earlier build recorded keeps no language, and only the fit card shows one.
  const kept = stored.application.language;
  const derives = kept === null && stored.fit !== null;
  return {
    application: listedOf(stored.application),
    runs: stored.runs.map(({ id: run, state, startedAt, endedAt, events, hidden }) => ({
      id: run,
      state,
      startedAt,
      endedAt,
      events: withAshbyMarked(services.playbooks, events),
      ...(hidden === undefined ? {} : { hidden }),
    })),
    fit: stored.fit,
    language: derives ? await workspace(languageGoingOut(files.folder, id)) : kept,
    cvs: stored.cvs,
    tailored: await tailoredView(
      files,
      id,
      stored.runs.flatMap((run) => run.events),
    ),
    ...runs.activity(id),
    fillDue: stored.due === "fill",
    turnDue: stored.due !== "none",
    messages: stored.messages,
    takesPictures: stored.takesPictures,
    formPictures: await keptFormPictures(files.folder, id),
    heldOpen,
    heldWaiting,
    agent,
  };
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
  current: Current,
): Promise<void> {
  const id = Number(retry.application);
  const { application } = await services.workspace(storedJob(id));
  const recipient = { searchModel: retry.searchModel };
  const confirmed = application.sourceUrl === null ? { recipient } : undefined;
  if (current()) void services.runs.goOn(id, application.sourceUrl, confirmed, current);
}

/**
 * The turn the person's word made due, as `again` starts it, unless a turn of the application is
 * at work as it would start, so two words sent at once start one turn (council on #212).
 */
async function againUnlessAtWork(
  services: JobServices,
  id: number,
  current?: Current,
): Promise<void> {
  const { application } = await services.workspace(storedJob(id));
  void services.runs.goOnUnlessAtWork(id, application.sourceUrl, current);
}

type Ordered = ReturnType<typeof requestOrder>["ordered"];

/**
 * The person's Hand back: their presses in the tab before it count no more, and every form still
 * held is dropped immediately (ARCHITECTURE §4.4). Only the next fill waits for earlier messages.
 */
function handedBack(services: JobServices, application: string, ordered: Ordered) {
  const id = Number(application);
  return services.runs.handBack(id, () => {
    personHandsBack(services.tab());
    dropForms();
    const saved = services.workspace(handBack(id)).then(() => services.changed(id));
    const ready = ordered(application, async (current) => {
      await saved;
      if (!current()) return undefined;
      return { link: (await services.workspace(storedJob(id))).application.sourceUrl, current };
    });
    return Promise.all([saved, ready]).then(([, request]) => request);
  });
}

/**
 * What follows a message the person wrote to the agent, once it is kept. While no turn works, the
 * turn the application is due starts and reads it, as Try again does. A fill starts nothing, since
 * the tab is the person's until their Hand back (ARCHITECTURE §4.3), and while a card waits on the person no turn is due:
 * the next turn reads the message then (Questions 19). A search starts nothing either: it reads
 * the starting words alone, and the person's Try again repeats it (owner, 2026-12-08). Only a
 * search that never began starts, as after a quit before it, since no Try again shows then.
 */
async function afterMessage(services: JobServices, id: number, current: Current): Promise<void> {
  services.changed(id);
  if (!current() || services.runs.working(id)) return;
  if (await services.workspace(startsOnMessage(id))) await againUnlessAtWork(services, id, current);
}

/**
 * Keeps a message from the box, and answers once it is kept: the turn it starts by `afterMessage`'s
 * rule goes on after the answer, as a message's pictures do, so a failure there is not the send's.
 */
async function messaged(
  services: JobServices,
  { application, text }: AgentMessage,
  current: Current,
) {
  const id = Number(application);
  const starts = await services.workspace(keepMessageStarts(id, text));
  services.changed(id);
  if (starts && current() && !services.runs.working(id))
    void againUnlessAtWork(services, id, current);
}

function serveMessages(window: BrowserWindow, services: JobServices, ordered: Ordered): void {
  handle(window, CHANNELS.sendJobMessage, AgentMessageSchema, (message) =>
    ordered(message.application, (current) => messaged(services, message, current)),
  );
  // A message whose pictures are refused is no message at all, and nothing follows it.
  handle(window, CHANNELS.sendJobPictures, PicturedMessageSchema, (message) =>
    ordered(message.application, (current) =>
      keptThen(services.workspace, services.files.folder, message, (id) =>
        afterMessage(services, id, current),
      ),
    ),
  );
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
  reply: QuestionAnswer,
  current: Current,
) {
  const id = Number(reply.application);
  // Answers are kept one at a time, so answers.json is written from the latest of them. An answer
  // kept when its file is not written shows on its card, as the page reads the card again.
  try {
    await answering.inTurn(async () => {
      await services.workspace(answerQuestion(id, givenAnswer(reply)));
      await services.workspace(keepAnswersFile(services.files.folder, id));
    });
  } finally {
    services.changed(id);
  }
  if (!current()) return;
  if (services.runs.working(id)) return services.runs.answeredAtWork(id, current);
  // A handoff or takeover still counts when the person reopens the app to answer.
  const { application, runs } = await services.workspace(storedJob(id));
  if (!needsHandBack(runs.at(-1)))
    void services.runs.goOnUnlessAtWork(id, application.sourceUrl, current);
}

/**
 * Keeps the person's answer. A yes goes on to the turn that is due, the fit turn, unless a turn is
 * at work: that one goes on to it when it ends well. A no to a job board goes on the same way, to
 * the CV of the pack the person sends. After "Not this site" the agent looks again (ARCHITECTURE §5).
 */
async function answer(services: JobServices, { application, ...given }: SiteAnswer) {
  const id = Number(application);
  const { link, asked } = await linkOf(services, id);
  await services.runs.answerSite(id, given);
  if (given.confirmed || asked?.board === true) {
    if (!services.runs.working(id)) void services.runs.goOn(id, link);
  } else if (asked !== undefined) {
    const told = { workspace: services.workspace, appLanguage: () => services.settings().language };
    const turn = jobTurnOf(told, id, link);
    void services.runs.turnThenFit({ application: id, link, turn });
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
  const { link } = await linkOf(services, id);
  if (!current()) return;
  await services.runs.chooseCv(id, Number(cv), language);
  if (!services.runs.working(id)) void services.runs.goOnUnlessAtWork(id, link, current);
}

const started = (result: Awaited<ReturnType<JobRuns["start"]>>): StartJobResult =>
  result.kind === "started" ? { kind: "started", application: String(result.application) } : result;

function serveRecord(
  window: BrowserWindow,
  services: JobServices,
  moves: Map<number, number>,
): void {
  handle(window, CHANNELS.moveApplication, MoveSchema, (move) =>
    moved(services, moves, move).catch((error: unknown) => {
      // The row menu names the job even after the person opens a different one.
      if (move.fromRow && move.status === "archived") throw error;
      services.actionFailed(error);
      return false;
    }),
  );
  handle(window, CHANNELS.getJob, ApplicationIdSchema, (id) => jobView(services, Number(id)));
  handle(window, CHANNELS.getBrowserActivity, Schema.Undefined, services.runs.browserActivity);
  handle(window, CHANNELS.getJobActivity, ApplicationIdSchema, (id) =>
    services.runs.activity(Number(id)),
  );
  handle(window, CHANNELS.getRecord, ApplicationIdSchema, (id) =>
    services.workspace(recordOf(services.files.folder, Number(id))),
  );
  handle(window, CHANNELS.checkPosting, ApplicationIdSchema, (id) =>
    services.watch.opened(Number(id)).catch(services.actionFailed),
  );
  handle(window, CHANNELS.savedCv, ApplicationIdSchema, (id) =>
    savedPrint(services.workspace, services.files.folder, Number(id)),
  );
  handle(window, CHANNELS.showCvFile, ApplicationIdSchema, (id) =>
    showCvFile(services.workspace, services.files.folder, Number(id), (file) =>
      shell.showItemInFolder(file),
    ),
  );
  handle(window, CHANNELS.savedCvPdf, ApplicationIdSchema, (id) =>
    savedPdf(services.workspace, services.files.folder, Number(id)),
  );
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
  handle(window, CHANNELS.chooseCv, CvChoiceSchema, (choice) =>
    ordered(choice.application, (current) => tailorAndFill(services, choice, current)).catch(
      cardFailed(choice.application),
    ),
  );
  handle(window, CHANNELS.handBack, ApplicationIdSchema, (id) =>
    handedBack(services, id, ordered).catch(services.actionFailed),
  );
  handle(window, CHANNELS.sendHeldForm, HeldSendSchema, ({ application, form }) =>
    services.held.send(Number(application), form).catch(services.actionFailed),
  );
  handle(window, CHANNELS.tryJobAgain, RetrySchema, (retry) =>
    ordered(retry.application, (current) => again(services, retry, current)).catch(
      services.actionFailed,
    ),
  );
  handle(window, CHANNELS.confirmJobProvider, ApplicationIdSchema, (id) => {
    const ask = runs.asked(Number(id));
    return ordered(id, async (current) => {
      const job = await services.workspace(storedJob(Number(id)));
      const agent = services.agentOf(job.picked);
      if (harnessOf(agent) !== "codex" || (ask && agent.providerFile !== ask.file)) return;
      const unsaved = await confirmAsk(ask, services.settings());
      const confirmed = { recipient: agent.providerFile, unsaved };
      if (current()) void runs.goOn(Number(id), job.application.sourceUrl, confirmed, current);
    }).catch(services.actionFailed);
  });
  handle(window, CHANNELS.pickJobAgent, AgentPickSchema, (pick) =>
    pickAgent(services, pick).catch(services.actionFailed),
  );
  handle(window, CHANNELS.answerSite, SiteAnswerSchema, (given) =>
    answer(services, given).catch(cardFailed(given.application)),
  );
  handle(window, CHANNELS.skipJob, ApplicationIdSchema, (id) =>
    runs.skip(Number(id)).catch(cardFailed(id)),
  );
}

/** Serves the runs of every application, each turn of which tells the page when its feed changes. */
export function serveJobs(window: BrowserWindow, services: JobServices): void {
  const { runs } = services;
  const [answering, approving, savingTab] = [oneAtATime(), oneAtATime(), oneAtATime()];
  // The number of the latest move of each application, counted as each arrives.
  const moves = new Map<number, number>();
  const { ordered, stop } = requestOrder(runs, moves);
  handle(window, CHANNELS.startJob, SentLinkSchema, async (sent) => started(await runs.send(sent)));
  handle(window, CHANNELS.saveTabJob, Schema.Undefined, () =>
    savingTab.inTurn(() =>
      saveTabJob({
        currentTab: services.currentTab,
        busy: runs.anyWorking,
        start: runs.start,
        changed: services.changed,
      }),
    ),
  );
  handle(window, CHANNELS.stopJob, StopJobSchema, stop);
  serveJobActions(window, services, ordered);
  // After a failed save the page reads the card again, which drops a change that no longer fits.
  // A saved CV goes on to the fill turn, which is due on the site the person confirmed. Approvals
  // go one at a time, so a second finds the first kept and writes no file over its CV.
  handle(window, CHANNELS.approveCv, CvApprovalSchema, (request) => {
    const id = Number(request.application);
    const sameJob = runs.stillCurrent(id);
    return ordered(request.application, async (current) => {
      try {
        const saved = await approving.inTurn(() => approveCv(services.files, request));
        if (!saved) return false;
        if (!current()) await services.workspace(notePausedApproval(id, !sameJob()));
      } finally {
        services.changed(id);
      }
      if (current() && !runs.working(id)) await againUnlessAtWork(services, id, current);
      return true;
    });
  });
  handle(window, CHANNELS.answerQuestion, QuestionAnswerSchema, (given) =>
    ordered(given.application, (current) => answeredQuestion(services, answering, given, current)),
  );
  serveMessages(window, services, ordered);
  serveRecord(window, services, moves);
}
