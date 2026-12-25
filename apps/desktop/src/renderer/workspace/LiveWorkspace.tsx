import { RotateCcw } from "lucide-react";
import {
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Button, SidebarButton } from "@applycalm/ui";
import { choicesOf } from "../../shared/choices.ts";
import { type JobActivity, type JobView, MESSAGE_MAX } from "../../shared/job.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { CoveredContext } from "../frame/covered.ts";
import { type Changed, offerArchive, snooze } from "../frame/job-saves.ts";
import { type PageAddress, PageAddressContext } from "../frame/page-address.ts";
import { undos } from "../frame/undo.ts";
import { useLanguage } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { useShownAgent } from "../menu-models.ts";
import { StepModePicker } from "../StepModePicker.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "./AgentPane.tsx";
import { AgentHeader } from "./AgentHeader.tsx";
import { AttachmentPreview } from "./AttachmentPreview.tsx";
import type { Preview } from "./attachment-preview.ts";
import { SettingsAgentPicker } from "./SettingsAgentPicker.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { CvKeepContext, useCvKeepOf } from "./cv-keep.ts";
import { DraftOwnerContext } from "./kept.ts";
import { hasDropped, onDropped } from "./dropped-pictures.ts";
import { Feed } from "./Feed.tsx";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { proposalsIn, turnedOff } from "./live-cv.ts";
import { StashControl } from "./StashControl.tsx";
import { fillsAgain } from "./live-fill.ts";
import { helperWorks } from "./live-helpers.ts";
import { applicationOf, workOnIn } from "./live-job.ts";
import type { AttachmentBlock } from "./picture-draft.ts";
import { QueuedComposer } from "./QueuedComposer.tsx";
import { atWork } from "../applications/live-record.ts";
import type { Status } from "../preview/model.ts";
import { agentWantedFor, type RunActions, RunActionsContext, retryOffFor } from "./run-actions.ts";
import { sentAnswer, sendTo } from "./send-files.ts";
import { useAttachmentDialogs } from "./use-attachment-dialogs.ts";
import { WaitingNotice } from "./WaitingNotice.tsx";

interface ReadFailure {
  readonly error: unknown;
  readonly activity: JobActivity | null;
}

async function readJob(id: string): Promise<JobView | ReadFailure> {
  try {
    return await window.applycalm.getJob(id);
  } catch (error) {
    try {
      return { error, activity: await window.applycalm.getJobActivity(id) };
    } catch (cause) {
      return { error: new AggregateError([error, cause]), activity: null };
    }
  }
}

/**
 * Application `id` and its runs, read again each time the main process says its feed changed. As it
 * opens, the main process asks whether its posting is still open (ARCHITECTURE §6.3).
 */
function useJob(id: string, settings: SettingsState["settings"]) {
  const [current, setCurrent] = useState<{
    view?: JobView;
    readAt?: Date;
    activity?: JobActivity | null;
    settings?: SettingsState["settings"];
    failedFor?: SettingsState["settings"];
    reload?: () => void;
    retrying?: boolean;
  }>();
  useEffect(() => {
    void window.applycalm.checkPosting(id);
  }, [id]);
  useEffect(() => {
    const reads = latestReads<JobView | ReadFailure>((view) => {
      if ("error" in view) {
        window.reportError(view.error);
        setCurrent((last) => ({
          ...(last?.view?.application.id === id ? last : {}),
          activity: view.activity,
          failedFor: settings,
          reload: read,
          retrying: false,
        }));
        return;
      }
      // Retry disappears on success. Leave focus alone if the person has moved elsewhere.
      if (document.activeElement?.matches("[data-part=retry-workspace]"))
        document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
      setCurrent({ view, settings, readAt: new Date() });
    });
    function read() {
      setCurrent((last) => (last?.reload ? { ...last, retrying: true } : last));
      void reads.read(() => readJob(id));
    }
    read();
    const stop = window.applycalm.onJobChanged((changed) => {
      if (changed === id) read();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [id, settings]);
  const view = current?.view?.application.id === id ? current.view : undefined;
  // A previous failure says nothing about the read that new settings just started.
  const reload = current?.failedFor === settings ? current.reload : undefined;
  const retrying = current?.retrying === true;
  const failed = reload !== undefined;
  const refreshing = !view || current?.settings !== settings || failed;
  // Keep the feed mounted so a pending CV choice survives the settings refresh.
  return {
    view,
    activity: current?.activity,
    readAt: current?.readAt,
    reload,
    retry: failed ? <RetryRead reload={reload} retrying={retrying} /> : null,
    off: failed && !retrying ? "unavailable" : refreshing ? "loading" : undefined,
    attach: !view ? "unopened" : view.takesPictures ? "on" : "early",
  } as const;
}

// A second click must land on the job title, clear of the reopened feed's buttons.
function RetryRead({
  reload,
  retrying,
}: {
  readonly reload: () => void;
  readonly retrying: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Button
      icon={RotateCcw}
      data-part="retry-workspace"
      aria-busy={retrying}
      aria-disabled={retrying}
      onClick={retrying ? undefined : reload}
    >
      {t("workspace.reload")}
    </Button>
  );
}

function UnopenedJob({ id, retry }: { readonly id: string; readonly retry: ReactNode }) {
  const { t } = useTranslation();
  const pending = useSyncExternalStore(onDropped, () => hasDropped(id));
  if (!retry) return <div className="flex-1" />;
  return (
    <>
      <header className="flex items-center gap-2 border-b border-line px-4 pt-3 pb-4">
        <SidebarButton />
        <h1 className="flex-1 text-title leading-snug font-semibold">{t("frame.workspace")}</h1>
        {retry}
      </header>
      <div role="alert" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
        <p className="text-body text-danger">{t("workspace.readFailed")}</p>
        {pending ? <p className="text-small text-ink-muted">{t("workspace.pendingDrop")}</p> : null}
      </div>
    </>
  );
}

// While a turn or a helper works, its line counts the seconds, as the approved run shows them.
function useNow(ticking: boolean, readAt: Date | undefined): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return readAt && readAt > now ? readAt : now;
}

const actionsFor = (
  { id: application, role }: Changed,
  address: PageAddress,
  searchModel: string | null,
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
  answerChoice: (number, choice, save) =>
    window.applycalm.answerQuestion({ application, number, choice, save }),
  answerApproval: (given) => window.applycalm.answerApproval(application, given),
  move: (status) => {
    void moved({ id: application, role }, status, address);
  },
  reviewForm: () => window.applycalm.reviewForm(application),
  stopHelper: (helper) => window.applycalm.stopHelper(application, helper),
  answerHelper: (helper, allow) => window.applycalm.answerHelper({ application, helper, allow }),
  openSearchLink: (link) => window.applycalm.openSearchLink({ application, link }),
  sendHeldForm: (form) => {
    void window.applycalm.sendHeldForm({ application, form });
  },
  showCvFile: () => window.applycalm.showCvFile(application),
  openEmailDraft: () => window.applycalm.openEmailDraft(application),
  steerQueued: (of) => window.applycalm.steerJobMessage({ application, ...of }),
  removeQueued: (of) => window.applycalm.removeJobMessage({ application, ...of }),
  limits: {
    application,
    wait: (run) => window.applycalm.waitForReset({ application, run }),
    callOff: () => window.applycalm.callOffWait(application),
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
  formPicture: (run, handoff) => window.applycalm.formPicture({ application, run, handoff }),
});

/**
 * Keeps the person's move. An application moved out of work opens its record (Questions 16),
 * unless a later move of theirs stood in its place.
 */
async function moved(job: Changed, status: Status, address: PageAddress): Promise<void> {
  const kept = await window.applycalm.moveApplication({ application: job.id, status });
  if (!kept) return;
  if (status === "archived") offerArchive(job, address, true);
  else undos.forget(job.id);
  if (!atWork(status)) address.go(`#applications/${job.id}`);
}

/** Whether the message box holds a message the main process takes (Questions 19). */
const sendable = (text: string): boolean => {
  const length = text.trim().length;
  return length > 0 && length <= MESSAGE_MAX;
};

interface LiveToolsProps {
  readonly id: string;
  readonly view: JobView;
  readonly state: SettingsState;
}

/**
 * The message box's controls: the drafts of application `id`, whether its agent asks before each
 * step, and the agent that runs its next turn.
 */
function LiveTools({ id, view, state }: LiveToolsProps) {
  useShownAgent(view.agent);
  return (
    <>
      <StashControl application={id} />
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <StepModePicker
          place="box"
          mode={view.stepMode ?? choicesOf(state.settings).stepMode}
          onPick={(mode) => void window.applycalm.pickStepMode({ application: id, mode })}
        />
        {/* The picker measures the room it stands in, so nothing else shares that room. */}
        <div className="flex min-w-0 flex-1 justify-end rtl:justify-start">
          <SettingsAgentPicker
            agent={view.agent}
            settings={state.settings}
            onPick={(change) => window.applycalm.pickJobAgent({ application: id, ...change })}
          />
        </div>
      </div>
    </>
  );
}

interface LiveWorkspaceProps {
  readonly route: string;
  readonly id: string;
  readonly state: SettingsState;
}

/** The places of the changes the tailored CV's card offers, which Approve CV keeps or drops. */
const offeredBy = (view: JobView | undefined): number[] =>
  view?.tailored?.sections.flatMap((section) =>
    section.lines.flatMap((line) => (line.change === undefined ? [] : [line.change.index])),
  ) ?? [];

/** What the person reads on the CV changes card of `view`. */
const reviewOf = (view: JobView | undefined) => ({
  offered: offeredBy(view),
  revision: view?.tailored?.revision,
  proposal: proposalsIn(view),
  off: turnedOff(view),
  takesComments: view !== undefined && workOnIn(view),
  ownGoes: view?.tailored?.original?.goes,
});

function useLiveApplication(
  { view, activity, readAt }: ReturnType<typeof useJob>,
  settings: SettingsState["settings"],
) {
  const stale = activity !== undefined;
  const detailed = settings.activity === "detailed";
  const { t } = useTranslation();
  const ticking = view !== undefined && (view.working || helperWorks(view));
  const now = useNow(!stale && ticking, readAt);
  const language = useLanguage();
  const words = { newApplication: t("start.newApplication"), language, detailed };
  return view === undefined ? undefined : applicationOf(view, words, stale ? null : now);
}

/** The run actions of application `id`, where `handBack` says the browser pane offers Hand back. */
function useRunActionsFor(
  id: string,
  view: JobView | undefined,
  handBack: boolean,
  files: { readonly attach: "on" | AttachmentBlock; readonly open: (file: Preview) => void },
) {
  const { attach, open } = files;
  const address = useContext(PageAddressContext);
  const searchModel =
    view?.application.sourceUrl === null && (view.agent.openCode || view.agent.cli)
      ? view.agent.model
      : null;
  const retryOff = view !== undefined && retryOffFor(view);
  const agentWanted = view !== undefined && agentWantedFor(view);
  const takesWords = view?.takesWords === true;
  const { t } = useTranslation();
  const role = view?.application.role ?? t("start.newApplication");
  return useMemo<RunActions>(() => {
    const { steerQueued, ...actions } = actionsFor({ id, role }, address, searchModel);
    return {
      ...actions,
      ...(takesWords && steerQueued ? { steerQueued } : {}),
      retryOff,
      agentWanted,
      handBackOff: !handBack,
      openPictures: (pictures, at) => open({ sent: pictures, at }),
      attach,
      openPreview: open,
    };
  }, [id, role, address, searchModel, retryOff, agentWanted, handBack, takesWords, attach, open]);
}

/** How far the turn at work has come with the stop it was told of. */
const stopOf = (turn: Pick<JobActivity, "stopping" | "ignoresStop"> | null | undefined) => ({
  stopping: turn?.stopping === true,
  ignoresStop: turn?.ignoresStop === true,
});

interface JobFeedProps {
  readonly id: string;
  readonly application: ReturnType<typeof useLiveApplication>;
  readonly retry: ReturnType<typeof useJob>["retry"];
}

/** The application's header and feed, or what stands there before it opened. */
function JobFeed({ id, application, retry }: JobFeedProps) {
  if (application === undefined) return <UnopenedJob id={id} retry={retry} />;
  return (
    <>
      <AgentHeader application={application} retry={retry} />
      <Feed key={id} application={application} />
    </>
  );
}

/** The Workspace of an application a job link started, with its feed and the real tab. */
export function LiveWorkspace({ route, id, state }: LiveWorkspaceProps) {
  const job = useJob(id, state.settings);
  const { view, activity, reload, retry, off, attach } = job;
  const application = useLiveApplication(job, state.settings);
  const turn = activity === undefined ? view : activity;
  const covered = useContext(CoveredContext);
  const preview = useAttachmentDialogs();
  const handBack = activity === undefined && application?.handBack === true;
  const refills = application !== undefined && fillsAgain(application);
  const actions = useRunActionsFor(id, view, handBack, { attach, open: preview.open });
  const review = useMemo(() => reviewOf(view), [view]);
  const keep = useCvKeepOf(id, review, reload);
  return (
    <RunActionsContext value={actions}>
      <CvKeepContext value={keep}>
        <DraftOwnerContext value={id}>
          <CoveredContext value={covered || preview.covered}>
            <AppFrame screen={route} current="workspace" openId={id} state={state}>
              <AgentPane>
                <JobFeed id={id} application={application} retry={retry} />
                <WaitingNotice application={id} />
                <QueuedComposer
                  application={id}
                  view={view}
                  settings={state.settings}
                  working={turn?.working === true}
                  takesWords={turn?.takesWords === true}
                  {...{ off, attach }}
                  canSend={sendable}
                  max={MESSAGE_MAX}
                  run={turn?.turnId?.toString()}
                  onSend={sendTo(id)}
                  picker={preview.picker}
                  onPreview={preview.open}
                  dropsOf={view === undefined ? undefined : id}
                  {...stopOf(turn)}
                  onStop={() => window.applycalm.stopJob(id, turn?.turnId, turn?.ignoresStop)}
                  tools={
                    view === undefined || off ? null : (
                      <LiveTools id={id} view={view} state={state} />
                    )
                  }
                />
              </AgentPane>
              <LiveBrowserPane
                settings={state.settings}
                application={id}
                handBack={handBack}
                refills={refills}
              />
            </AppFrame>
          </CoveredContext>
          <AttachmentPreview preview={preview.shown} onClose={preview.close} />
        </DraftOwnerContext>
      </CvKeepContext>
    </RunActionsContext>
  );
}
