// What the buttons in the feed of a live application do.
import { useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { JobView } from "../../shared/job.ts";
import type { GoOnWith } from "../../shared/limits.ts";
import { searchModelOf } from "../../shared/shown-agent.ts";
import { justApplied } from "../applications/just-applied.ts";
import { atWork } from "../applications/live-record.ts";
import { type Changed, offerArchive, snooze } from "../frame/job-saves.ts";
import { type PageAddress, PageAddressContext } from "../frame/page-address.ts";
import { undos } from "../frame/undo.ts";
import type { Status } from "../preview/model.ts";
import type { Preview } from "./attachment-preview.ts";
import { forkActions } from "./fork-actions.ts";
import { forkName } from "./fork-item.ts";
import type { AttachmentBlock } from "./picture-draft.ts";
import { agentWantedFor, retryOffFor, type RunActions } from "./run-actions.ts";
import { sentAnswer } from "./send-files.ts";
import { useRewind } from "./use-rewind.ts";

async function goneOnWith(to: GoOnWith, sourceUrl: string | null): Promise<boolean> {
  const kept = await window.applycalm.goOnWith(to);
  // The page still shows the agent at its limit, so the retry names the one just picked.
  if (kept)
    void window.applycalm.tryJobAgain(to.application, searchModelOf(to.fallback, sourceUrl));
  return kept;
}

/** What the ready card does with the form of `application`. */
const formActions = (application: string) =>
  ({
    reviewForm: () => window.applycalm.reviewForm(application),
    openForm: () => window.applycalm.openForm(application),
    fillAgain: () => window.applycalm.fillAgain(application),
    askSiteAgain: (way) => window.applycalm.askSiteAgain(application, way),
    notArrived: () => window.applycalm.notArrived(application),
    formPicture: (run, handoff) => window.applycalm.formPicture({ application, run, handoff }),
  }) satisfies Partial<RunActions>;

const actionsFor = (
  { id: application, role }: Changed,
  address: PageAddress,
  { searchModel, sourceUrl }: { searchModel: string | null; sourceUrl: string | null },
): RunActions => ({
  searchModel,
  answerSite: (answer) => {
    void window.applycalm.answerSite({ application, ...answer });
  },
  tryAgain: () => {
    void window.applycalm.tryJobAgain(application, searchModel);
  },
  sendToProvider: () => {
    void window.applycalm.confirmJobProvider(application);
  },
  chooseCv: (cv, language) => {
    void window.applycalm.chooseCv({ application, cv, language });
  },
  skip: () => {
    void window.applycalm.skipJob(application);
  },
  answerQuestion: (number, text, save, files) =>
    sentAnswer({ application, number, text, save }, files),
  leaveBlank: (number) => window.applycalm.answerQuestion({ application, number, blank: true }),
  answerChoice: (number, choice, save) =>
    window.applycalm.answerQuestion({ application, number, choice, save }),
  answerApproval: (given) => window.applycalm.answerApproval(application, given),
  move: (status) => {
    void moved({ id: application, role }, status, address);
  },
  ...formActions(application),
  stopHelper: (helper) => window.applycalm.stopHelper(application, helper),
  answerHelper: (helper, allow) => window.applycalm.answerHelper({ application, helper, allow }),
  openAskedSite: (card) => window.applycalm.openAskedSite({ application, ...card }),
  openSearchLink: (link) => window.applycalm.openSearchLink({ application, link }),
  sendHeldForm: (form) => {
    void window.applycalm.sendHeldForm({ application, form });
  },
  fork: forkActions(application, address),
  showCvFile: () => window.applycalm.showCvFile(application),
  openEmailDraft: () => window.applycalm.openEmailDraft(application),
  steerQueued: (of) => window.applycalm.steerJobMessage({ application, ...of }),
  removeQueued: (of) => window.applycalm.removeJobMessage({ application, ...of }),
  limits: {
    application,
    wait: (run) => window.applycalm.waitForReset({ application, run }),
    callOff: () => window.applycalm.callOffWait(application),
    goOnWith: (run, fallback) => goneOnWith({ application, run, fallback }, sourceUrl),
    openDataControls: () => window.applycalm.openDataControls(),
    snooze: (until, before) =>
      snooze({ id: application, role }, until?.toISOString() ?? null, before),
  },
  documentText: (id, copy) =>
    window.applycalm.jobDocument({
      application,
      document: id,
      ...(copy === undefined ? {} : { copy }),
    }),
  picture: (id) => window.applycalm.jobPicture({ application, picture: id }),
});

/**
 * Keeps the person's move. An application moved out of work opens its record (Questions 16),
 * unless a later move of theirs stood in its place, or they went to another page meanwhile.
 */
export async function moved(
  job: Changed,
  status: Status,
  address: PageAddress,
  calls: Pick<ApplyCalmBridge, "moveApplication"> = window.applycalm,
): Promise<void> {
  const from = address.current();
  const kept = await calls.moveApplication({ application: job.id, status });
  if (!kept) return;
  if (status === "archived") offerArchive(job, address, true);
  else undos.forget(job.id);
  if (status === "applied") justApplied.note(job.id);
  if (!atWork(status) && address.current() === from) address.go(`#applications/${job.id}`);
}

/** The run actions of application `id`, where `handBack` says the browser pane offers Hand back. */
export function useRunActionsFor(
  id: string,
  view: JobView | undefined,
  handBack: boolean,
  box: {
    readonly attach: "on" | AttachmentBlock;
    readonly off: "unavailable" | "loading" | undefined;
    readonly open: (file: Preview) => void;
  },
) {
  const { attach, open } = box;
  const address = useContext(PageAddressContext);
  const sourceUrl = view?.application.sourceUrl ?? null;
  const searchModel = view === undefined ? null : searchModelOf(view.agent, sourceUrl);
  const retryOff = view !== undefined && retryOffFor(view);
  const agentWanted = view !== undefined && agentWantedFor(view);
  const takesWords = view?.takesWords === true;
  const rewind = useRewind(id, box.off === undefined ? view : undefined);
  const { t } = useTranslation();
  const role = forkName(view?.family, id) ?? view?.application.role ?? t("start.newApplication");
  return useMemo<RunActions>(() => {
    const { steerQueued, ...actions } = actionsFor({ id, role }, address, {
      searchModel,
      sourceUrl,
    });
    return {
      ...actions,
      ...(takesWords && steerQueued ? { steerQueued } : {}),
      ...(rewind === undefined ? {} : { rewind }),
      retryOff,
      agentWanted,
      handBackOff: !handBack,
      openPictures: (pictures, at) => open({ sent: pictures, at }),
      attach,
      openPreview: open,
    };
  }, [
    id,
    role,
    address,
    searchModel,
    sourceUrl,
    retryOff,
    agentWanted,
    handBack,
    takesWords,
    rewind,
    attach,
    open,
  ]);
}
