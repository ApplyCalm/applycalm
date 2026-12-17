// The IPC handlers of the run a job link or a company and role starts. Each parses what the page sends before it is used
// (rule 26), and the page names an application only by its id.
import { type AgentChoice, agentChoiceOf, changeAgent } from "@applycalm/core/agent-choices";
import { ApplicationNotFound, AT_WORK, listApplications } from "@applycalm/core/applications";
import { shownMessages, takesPictures } from "@applycalm/core/attachments";
import { handBack } from "@applycalm/core/fill";
import { keptFormPictures } from "@applycalm/core/form-pictures";
import { listCvs } from "@applycalm/core/cvs";
import { dueTurn, jobFit } from "@applycalm/core/fit";
import { keepMessageStarts, startsOnMessage } from "@applycalm/core/messages";
import { answerQuestion } from "@applycalm/core/questions";
import { runsOf } from "@applycalm/core/runs";
import { keepAnswersFile, moveApplication } from "@applycalm/core/tracking";
import { dropForms } from "@applycalm/browser-engine/held";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import type { TabState } from "@applycalm/browser-engine/tab";
import { lookAgainTurn } from "@applycalm/harness-bridge/tools/job-task";
import { type BrowserWindow, clipboard, shell, type WebContents } from "electron";
import { Effect, Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type AgentMessage,
  AgentMessageSchema,
  type AgentPick,
  AgentPickSchema,
  ApplicationIdSchema,
  CvApprovalSchema,
  type CvChoice,
  CvChoiceSchema,
  HeldSendSchema,
  type JobView,
  type QuestionAnswer,
  QuestionAnswerSchema,
  type SiteAnswer,
  SentLinkSchema,
  SiteAnswerSchema,
  type StartJobResult,
} from "../shared/job.ts";
import {
  DocumentAskSchema,
  FormPictureAskSchema,
  PictureAskSchema,
  PicturedMessageSchema,
} from "../shared/job-pictures.ts";
import { givenAnswer } from "./answer-words.ts";
import { type Move, MoveSchema } from "../shared/record.ts";
import type { Settings } from "../shared/settings.ts";
import { listedOf, recordOf, storedStatus } from "./applications-view.ts";
import { approveCv, type TailoredFiles, tailoredView } from "./cv-approve.ts";
import { savedPdf, savedPrint, showCvFile } from "./cv-saved.ts";
import type { HeldLines } from "./held-lines.ts";
import { handle } from "./ipc.ts";
import { jobDocument } from "./job-document.ts";
import { messagesTo } from "./job-told.ts";
import { openEmailDraft } from "./job-pack.ts";
import { formPictureAddress, keptThen, pictureAddress } from "./job-pictures.ts";
import type { JobRuns } from "./job-run.ts";
import { type OneAtATime, oneAtATime } from "./one-at-a-time.ts";
import { notePausedApproval } from "./job-next.ts";
import type { PostingWatch } from "./posting-watch.ts";
import { confirmAsk, type RunAgent } from "./run-agent.ts";
import { saveTabJob } from "./save-tab-job.ts";
import type { Workspace } from "./workspace.ts";

export interface JobServices {
  readonly runs: JobRuns;
  /** Asks about the posting of an application the person opens (ARCHITECTURE §6.3). */
  readonly watch: PostingWatch;
  readonly workspace: Workspace;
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
  const stored = await workspace(storedJob(id));
  const { account, model, effort, serviceTier, openCode } = services.agentOf(stored.picked);
  return {
    application: listedOf(stored.application),
    runs: stored.runs.map(({ id: run, state, startedAt, endedAt, events }) => ({
      id: run,
      state,
      startedAt,
      endedAt,
      events,
    })),
    working: runs.working(id),
    fit: stored.fit,
    cvs: stored.cvs,
    tailored: await tailoredView(
      files,
      id,
      stored.runs.flatMap((run) => run.events),
    ),
    drives: runs.drives(id),
    personsTab: runs.personsTab(id),
    fillDue: stored.due === "fill",
    messages: stored.messages,
    takesPictures: stored.takesPictures,
    formPictures: await keptFormPictures(files.folder, id),
    heldOpen: held.open(id),
    agent: { account, model, effort, serviceTier, ...(openCode ? { openCode: true } : {}) },
  };
}

/** The job link of application `id`, and the address of the last site the person was asked about. */
async function linkOf({ workspace }: JobServices, id: number) {
  const { application, runs } = await workspace(storedJob(id));
  if (application.sourceUrl === null) throw new ApplicationNotFound({ id });
  const asked = runs.flatMap((run) => run.events).findLast((event) => event.kind === "site");
  return { link: application.sourceUrl, asked: asked?.kind === "site" ? asked.address : undefined };
}

const OWN_CODEX: AgentChoice = { account: null, model: null, effort: null, serviceTier: null };

/**
 * Keeps the part of an application's agent the person picked, on top of the agent its page shows,
 * so a pick made before the page showed the one before it keeps both. The page names an account
 * Settings lists, or none.
 */
async function pickAgent(services: JobServices, { application, ...change }: AgentPick) {
  const { account } = change;
  // An account Settings no longer lists resolves to the person's own Codex.
  if (account !== undefined && account !== null)
    if (services.agentOf({ ...OWN_CODEX, account }).account !== account)
      throw new Error(`Codex account ${account} is not in the settings.`);
  const shown = (stored: AgentChoice | undefined): AgentChoice => {
    const agent = services.agentOf(stored);
    if (agent.openCode) throw new Error("Select Codex before changing its account or model.");
    const { account: selected, model, effort, serviceTier } = agent;
    return { account: selected, model, effort, serviceTier };
  };
  await services.workspace(changeAgent(Number(application), change, shown));
  services.changed(Number(application));
}

/**
 * Runs the turn application `id` is due, as Try again does (job-next.ts). One started from words
 * has no link until its search finds one.
 */
async function again(services: JobServices, id: number, current: () => boolean): Promise<void> {
  const { application } = await services.workspace(storedJob(id));
  if (current()) void services.runs.goOn(id, application.sourceUrl);
}

/**
 * The turn the person's word made due, as `again` starts it, unless a turn of the application is
 * at work as it would start, so two words sent at once start one turn (council on #212).
 */
async function againUnlessAtWork(
  services: JobServices,
  id: number,
  current?: () => boolean,
): Promise<void> {
  const { application } = await services.workspace(storedJob(id));
  void services.runs.goOnUnlessAtWork(id, application.sourceUrl, current);
}

/**
 * The person's Hand back: their presses in the tab before it count no more, and every form still
 * held is dropped immediately (ARCHITECTURE §4.4). Only the next fill waits for earlier messages.
 */
async function handedBack(
  services: JobServices,
  application: string,
  ordered: ReturnType<typeof requestOrder>["ordered"],
): Promise<void> {
  const id = Number(application);
  personHandsBack(services.tab());
  dropForms();
  const saved = services.workspace(handBack(id)).then(() => services.changed(id));
  const resume = ordered(application, async (current) => {
    await saved;
    if (current()) await againUnlessAtWork(services, id, current);
  });
  await Promise.all([saved, resume]);
}

/**
 * What follows a message the person wrote to the agent, once it is kept. While no turn works, the
 * turn the application is due starts and reads it, as Try again does. A fill starts nothing, since
 * the tab is the person's until their Hand back (ARCHITECTURE §4.3), and while a card waits on the person no turn is due:
 * the next turn reads the message then (Questions 19). A search starts nothing either: it reads
 * the starting words alone, and the person's Try again repeats it (owner, 2026-12-08). Only a
 * search that never began starts, as after a quit before it, since no Try again shows then.
 */
async function afterMessage(
  services: JobServices,
  id: number,
  current: () => boolean,
): Promise<void> {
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
  current: () => boolean,
) {
  const id = Number(application);
  const starts = await services.workspace(keepMessageStarts(id, text));
  services.changed(id);
  if (starts && current() && !services.runs.working(id))
    void againUnlessAtWork(services, id, current);
}

// A slow read must precede the next turn. Stop takes effect immediately, even for
// messages that are still saving and would otherwise start that turn.
function requestOrder(runs: JobRuns, moves: ReadonlyMap<number, number>) {
  const pending = new Map<number, OneAtATime>();
  const stops = new Map<number, number>();
  function stop(id: number) {
    stops.set(id, (stops.get(id) ?? 0) + 1);
    return runs.stop(id);
  }
  async function ordered<T>(application: string, step: (current: () => boolean) => Promise<T>) {
    const id = Number(application);
    const move = moves.get(id);
    const stopped = stops.get(id);
    const current = runs.stillCurrent(id);
    const queue = pending.get(id) ?? oneAtATime();
    pending.set(id, queue);
    const result = queue.inTurn(() =>
      step(() => stops.get(id) === stopped && moves.get(id) === move && current()),
    );
    const last = queue.idle();
    try {
      return await result;
    } finally {
      if (queue.idle() === last) pending.delete(id);
    }
  }
  return { ordered, stop };
}

function serveMessages(
  window: BrowserWindow,
  services: JobServices,
  ordered: ReturnType<typeof requestOrder>["ordered"],
): void {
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
  handle(window, CHANNELS.chooseCv, CvChoiceSchema, (choice) =>
    ordered(choice.application, (current) => tailorAndFill(services, choice, current)),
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
 * Keeps the person's answer on a question card, and writes answers.json in the application's
 * folder. Once none waits, the fill turn goes on, unless a turn is at work, as when the asking turn
 * is still ending: that one goes on when it ends well.
 */
async function answeredQuestion(
  services: JobServices,
  answering: OneAtATime,
  reply: QuestionAnswer,
  current: () => boolean,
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
  if (current() && !services.runs.working(id)) await againUnlessAtWork(services, id, current);
}

/**
 * Keeps the person's answer. A yes goes on to the turn that is due, the fit turn, unless a turn is
 * at work: that one goes on to it when it ends well. After "Not this site" the agent looks again
 * (ARCHITECTURE §5).
 */
async function answer(services: JobServices, { application, ...given }: SiteAnswer) {
  const id = Number(application);
  const { link, asked } = await linkOf(services, id);
  await services.runs.answerSite(id, given);
  if (given.confirmed) {
    if (!services.runs.working(id)) void services.runs.goOn(id, link);
  } else if (asked !== undefined) {
    // Read once at work, so a message kept while the turn waited to start is in it.
    const told = { workspace: services.workspace, appLanguage: () => services.settings().language };
    const turn = async () => lookAgainTurn(link, asked, await messagesTo(told, id));
    void services.runs.turnThenFit({ application: id, link, turn });
  }
}

/**
 * Keeps the person's Tailor and fill, then tailors the CV, unless a turn is at work: the fit turn
 * goes on to tailoring when it ends well.
 */
async function tailorAndFill(
  services: JobServices,
  { application, cv }: CvChoice,
  current: () => boolean,
) {
  const id = Number(application);
  const { link } = await linkOf(services, id);
  if (!current()) return;
  await services.runs.chooseCv(id, Number(cv));
  if (!services.runs.working(id)) void services.runs.goOnUnlessAtWork(id, link, current);
}

/**
 * Keeps the person's move of an application. A move out of work stops the turn at work first, and
 * one queued before the move, so no turn works after it, and none is due (tracking.ts). It waits
 * for turns to begin, so a move made after it may be kept first, and `moves` lets that one stand.
 * Gives whether this move was kept.
 */
async function moved(
  services: JobServices,
  moves: Map<number, number>,
  given: Move,
): Promise<boolean> {
  const id = Number(given.application);
  const to = storedStatus(given.status);
  const mine = (moves.get(id) ?? 0) + 1;
  moves.set(id, mine);
  const move = () => services.workspace(moveApplication(id, to));
  let kept = true;
  if (AT_WORK.includes(to)) await move();
  else kept = await services.runs.leaveWork(id, move, () => moves.get(id) === mine);
  services.changed(id);
  return kept;
}

const started = (result: Awaited<ReturnType<JobRuns["start"]>>): StartJobResult =>
  result.kind === "started" ? { kind: "started", application: String(result.application) } : result;

function serveRecord(
  window: BrowserWindow,
  services: JobServices,
  moves: Map<number, number>,
): void {
  handle(window, CHANNELS.moveApplication, MoveSchema, (move) => moved(services, moves, move));
  handle(window, CHANNELS.getRecord, ApplicationIdSchema, (id) =>
    services.workspace(recordOf(services.files.folder, Number(id))),
  );
  handle(window, CHANNELS.checkPosting, ApplicationIdSchema, (id) =>
    services.watch.opened(Number(id)),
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
  handle(window, CHANNELS.getJob, ApplicationIdSchema, (id) => jobView(services, Number(id)));
  handle(window, CHANNELS.stopJob, ApplicationIdSchema, (id) => stop(Number(id)));
  handle(window, CHANNELS.tryJobAgain, ApplicationIdSchema, (id) =>
    ordered(id, (current) => again(services, Number(id), current)),
  );
  handle(window, CHANNELS.confirmJobProvider, ApplicationIdSchema, (id) => {
    const ask = runs.asked(Number(id));
    return ordered(id, async (current) => {
      const job = await services.workspace(storedJob(Number(id)));
      const agent = services.agentOf(job.picked);
      if (agent.openCode || (ask && agent.providerFile !== ask.file)) return;
      await confirmAsk(ask, services.settings());
      if (current()) void runs.goOn(Number(id), job.application.sourceUrl, agent.providerFile);
    });
  });
  handle(window, CHANNELS.pickJobAgent, AgentPickSchema, (pick) => pickAgent(services, pick));
  handle(window, CHANNELS.answerSite, SiteAnswerSchema, (given) => answer(services, given));
  handle(window, CHANNELS.skipJob, ApplicationIdSchema, (id) => runs.skip(Number(id)));
  // After a failed save the page reads the card again, which drops a change that no longer fits.
  // A saved CV goes on to the fill turn, which is due on the site the person confirmed. Approvals
  // go one at a time, so a second finds the first kept and writes no file over its CV.
  handle(window, CHANNELS.approveCv, CvApprovalSchema, ({ application, kept }) => {
    const id = Number(application);
    const sameJob = runs.stillCurrent(id);
    return ordered(application, async (current) => {
      try {
        await approving.inTurn(() => approveCv(services.files, id, kept));
        if (!current()) await services.workspace(notePausedApproval(id, !sameJob()));
      } finally {
        services.changed(id);
      }
      if (current() && !runs.working(id)) await againUnlessAtWork(services, id, current);
    });
  });
  handle(window, CHANNELS.takeControl, ApplicationIdSchema, (id) => runs.takeControl(Number(id)));
  handle(window, CHANNELS.handBack, ApplicationIdSchema, (id) => handedBack(services, id, ordered));
  handle(window, CHANNELS.sendHeldForm, HeldSendSchema, ({ application, form }) =>
    services.held.send(Number(application), form),
  );
  handle(window, CHANNELS.answerQuestion, QuestionAnswerSchema, (given) =>
    ordered(given.application, (current) => answeredQuestion(services, answering, given, current)),
  );
  serveMessages(window, services, ordered);
  serveRecord(window, services, moves);
}
