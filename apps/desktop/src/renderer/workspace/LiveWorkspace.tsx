import { RotateCcw } from "lucide-react";
import {
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Button, SidebarButton } from "@applycalm/ui";
import { type JobActivity, type JobView, MESSAGE_MAX } from "../../shared/job.ts";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import { type CodexAccount, colourOf } from "../../shared/settings.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { CoveredContext } from "../frame/covered.ts";
import { attachmentDialog } from "./folder-files.ts";
import { type PageAddress, PageAddressContext } from "../frame/page-address.ts";
import { useLanguage } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { isSettings } from "../settings/sections.ts";
import { readCatalog } from "../settings/providers/use-codex-accounts.ts";
import { AgentPane } from "./AgentPane.tsx";
import { AgentHeader } from "./AgentHeader.tsx";
import { AgentPicker } from "./AgentPicker.tsx";
import { Composer } from "./Composer.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { PicturePreview } from "./ComposerPictures.tsx";
import { CvKeepContext, useCvKeepOf } from "./cv-keep.ts";
import { DraftOwnerContext } from "./kept.ts";
import { hasDropped, onDropped } from "./dropped-pictures.ts";
import { Feed } from "./Feed.tsx";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { proposalsIn, turnedOff } from "./live-cv.ts";
import { applicationOf, workOnIn } from "./live-job.ts";
import type { DraftAttachment } from "./picture-draft.ts";
import { HOLD_MS, pressed } from "./more-menu.ts";
import { atWork } from "../applications/live-record.ts";
import type { Status } from "../preview/model.ts";
import { type RunActions, RunActionsContext, retryOffFor } from "./run-actions.ts";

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

// While a turn works, its line counts the seconds, as the approved run shows them.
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
  application: string,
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
  answerQuestion: (number, text, save) =>
    window.applycalm.answerQuestion({ application, number, text, save }),
  answerChoice: (number, choice, save) =>
    window.applycalm.answerQuestion({ application, number, choice, save }),
  move: (status) => {
    void moved(application, status, address);
  },
  reviewForm: () => window.applycalm.reviewForm(application),
  openSearchLink: (link) => window.applycalm.openSearchLink({ application, link }),
  sendHeldForm: (form) => {
    void window.applycalm.sendHeldForm({ application, form });
  },
  showCvFile: () => window.applycalm.showCvFile(application),
  openEmailDraft: () => window.applycalm.openEmailDraft(application),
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
 * Sends the box's message, and fails when the main process did not keep it. With pictures, the
 * answer says whether the main process kept them, and why not when it kept none.
 */
async function sent(
  application: string,
  text: string,
  pictures: readonly DraftAttachment[],
): Promise<PictureRefusal | undefined> {
  if (pictures.length === 0) {
    await window.applycalm.sendJobMessage({ application, text });
    return undefined;
  }
  const sending = pictures.map(({ name, bytes }) => ({ name, bytes }));
  const answer = await window.applycalm.sendJobPictures({ application, text, pictures: sending });
  if (answer.kept) return undefined;
  const { reason, picture } = answer;
  return picture === undefined ? { reason } : { reason, picture };
}

/**
 * Keeps the person's move. An application moved out of work opens its record (Questions 16),
 * unless a later move of theirs stood in its place.
 */
async function moved(application: string, status: Status, address: PageAddress): Promise<void> {
  const kept = await window.applycalm.moveApplication({ application, status });
  if (kept && !atWork(status)) address.go(`#applications/${application}`);
}

/** Whether the message box holds a message the main process takes (Questions 19). */
const sendable = (text: string): boolean => {
  const length = text.trim().length;
  return length > 0 && length <= MESSAGE_MAX;
};

const NO_ACCOUNTS: readonly CodexAccount[] = [];

/** The agent that runs application `id`'s next turn, which the main process keeps. */
function LiveAgentPicker({
  id,
  view,
  state,
}: {
  readonly id: string;
  readonly view: JobView;
  readonly state: SettingsState;
}) {
  return (
    <AgentPicker
      settingsOpen={isSettings(location.hash.slice(1))}
      agent={view.agent}
      piInPicker={state.settings.piInPicker}
      directInPicker={state.settings.directInPicker}
      offMenu={state.settings.offMenu}
      piModel={state.settings.piModel}
      directModel={
        state.settings.openCode?.source === "direct" ? state.settings.openCode.model : undefined
      }
      cliModel={state.settings.cliModel}
      accounts={state.settings.codexAccounts ?? NO_ACCOUNTS}
      ownColour={colourOf(state.settings.ownCodex)}
      readCatalog={readCatalog}
      onPick={(change) => window.applycalm.pickJobAgent({ application: id, ...change })}
    />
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
});

// A second click on Close or the backdrop must not reach the employer's form.
function useAttachmentDialogs() {
  const [dialog, open] = useReducer(attachmentDialog, undefined);
  const [press, hold] = useState<Event>();
  useEffect(() => {
    if (!press) return undefined;
    const timer = setTimeout(() => hold(undefined), HOLD_MS);
    return () => clearTimeout(timer);
  }, [press]);
  const close = (event: Event) => {
    if (pressed(event)) hold(event);
    open(undefined);
  };
  return {
    picture: dialog && "address" in dialog ? dialog : undefined,
    picker: { source: dialog && "picked" in dialog ? dialog : undefined, choose: open, close },
    covered: dialog !== undefined || press !== undefined,
    open,
    close,
  };
}

function useLiveApplication(
  { view, activity, readAt }: ReturnType<typeof useJob>,
  settings: SettingsState["settings"],
) {
  const stale = activity !== undefined;
  const detailed = settings.activity === "detailed";
  const { t } = useTranslation();
  const now = useNow(!stale && view?.working === true, readAt);
  const language = useLanguage();
  const words = { newApplication: t("start.newApplication"), language, detailed };
  return view === undefined ? undefined : applicationOf(view, words, stale ? null : now);
}

/** The run actions of application `id`, where `handBack` says the browser pane offers Hand back. */
function useRunActionsFor(id: string, view: JobView | undefined, handBack: boolean) {
  const address = useContext(PageAddressContext);
  const searchModel =
    view?.application.sourceUrl === null && (view.agent.openCode || view.agent.cli)
      ? view.agent.model
      : null;
  const retryOff = view !== undefined && retryOffFor(view);
  return useMemo(
    () => ({ ...actionsFor(id, address, searchModel), retryOff, handBackOff: !handBack }),
    [id, address, searchModel, retryOff, handBack],
  );
}

/** The Workspace of an application a job link started, with its feed and the real tab. */
export function LiveWorkspace({ route, id, state }: LiveWorkspaceProps) {
  const job = useJob(id, state.settings);
  const { view, activity, reload, retry, off, attach } = job;
  const application = useLiveApplication(job, state.settings);
  const turn = activity === undefined ? view : activity;
  const working = turn?.working === true;
  const covered = useContext(CoveredContext);
  const preview = useAttachmentDialogs();
  const handBack = activity === undefined && application?.handBack === true;
  const actions = useRunActionsFor(id, view, handBack);
  const review = useMemo(() => reviewOf(view), [view]);
  const keep = useCvKeepOf(id, review, reload);
  return (
    <RunActionsContext value={actions}>
      <CvKeepContext value={keep}>
        <DraftOwnerContext value={id}>
          <CoveredContext value={covered || preview.covered}>
            <AppFrame screen={route} current="workspace" openId={id} state={state}>
              <AgentPane>
                {application === undefined ? (
                  <UnopenedJob id={id} retry={retry} />
                ) : (
                  <>
                    <AgentHeader application={application} retry={retry} />
                    <Feed key={id} application={application} />
                  </>
                )}
                <Composer
                  working={working}
                  off={off}
                  canSend={sendable}
                  max={MESSAGE_MAX}
                  run={turn?.turnId?.toString()}
                  onSend={(text, pictures) => sent(id, text, pictures)}
                  attach={attach}
                  picker={preview.picker}
                  onPreview={preview.open}
                  dropsOf={view === undefined ? undefined : id}
                  onStop={() => window.applycalm.stopJob(id, turn?.turnId)}
                  tools={
                    view === undefined || off ? null : (
                      <LiveAgentPicker id={id} view={view} state={state} />
                    )
                  }
                />
              </AgentPane>
              <LiveBrowserPane handBack={handBack ? id : undefined} />
            </AppFrame>
          </CoveredContext>
          <PicturePreview picture={preview.picture} onClose={preview.close} />
        </DraftOwnerContext>
      </CvKeepContext>
    </RunActionsContext>
  );
}
