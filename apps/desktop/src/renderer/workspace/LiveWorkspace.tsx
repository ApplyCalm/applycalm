import { RotateCcw } from "lucide-react";
import { type MouseEvent, useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { choicesOf } from "../../shared/choices.ts";
import { proposalOf } from "../../shared/cv-ask.ts";
import { type JobActivity, type JobView, MESSAGE_MAX } from "../../shared/job.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { CoveredContext, DialogOpenContext, useOpenDialogs } from "../frame/covered.ts";
import { useLanguage } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { useShownAgent } from "../menu-models.ts";
import { StepModePicker } from "../StepModePicker.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "./AgentPane.tsx";
import { AgentHeader } from "./AgentHeader.tsx";
import { AttachmentPreview } from "./AttachmentPreview.tsx";
import { SettingsAgentPicker } from "./SettingsAgentPicker.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { Comparing } from "./CompareCvs.tsx";
import { CvKeepContext, useCvKeepOf } from "./cv-keep.ts";
import { DraftOwnerContext, useKept } from "./kept.ts";
import { keptPick } from "./kept-pick.ts";
import { Feed } from "./Feed.tsx";
import { ForkNotice } from "./ForkNotice.tsx";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import type { JobPages } from "./next-page.ts";
import { turnedOff } from "./live-cv.ts";
import { StashControl } from "./StashControl.tsx";
import { fillsAgain } from "./live-fill.ts";
import { helperWorks } from "./live-helpers.ts";
import { applicationOf } from "./live-job.ts";
import { workOnIn } from "./live-portal.ts";
import { QueuedComposer } from "./QueuedComposer.tsx";
import type { Application } from "../preview/model.ts";
import { useRunActionsFor } from "./live-actions.ts";
import { RunActionsContext } from "./run-actions.ts";
import { sendTo } from "./send-files.ts";
import { sides } from "./side-box.ts";
import { SideRoom } from "./SideRoom.tsx";
import { TwoModelsContext, useTwoModels } from "./two-models.ts";
import { useAttachmentDialogs } from "./use-attachment-dialogs.ts";
import { SideChatContext, useSideChat } from "./use-side-chat.ts";
import { keepClear } from "./second-click.ts";
import { UnopenedJob } from "./UnopenedJob.tsx";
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

/** What the last read of an application left, and how to read again after one that failed. */
interface LastRead {
  readonly view?: JobView;
  readonly readAt?: Date;
  readonly activity?: JobActivity | null;
  readonly settings?: SettingsState["settings"];
  readonly failedFor?: SettingsState["settings"];
  readonly reload?: () => void;
  readonly keepClear?: (area: DOMRect) => void;
  readonly retrying?: boolean;
}

/**
 * Application `id` and its runs, read again each time the main process says its feed changed. As it
 * opens, the main process asks whether its posting is still open (ARCHITECTURE §6.3).
 */
export function useJob(id: string, settings: SettingsState["settings"]) {
  const [current, setCurrent] = useState<LastRead>();
  useEffect(() => {
    void window.applycalm.checkPosting(id);
  }, [id]);
  useEffect(() => {
    let letGo: (() => void) | undefined;
    const reads = latestReads<JobView | ReadFailure>((view) => {
      if ("error" in view) {
        letGo?.();
        window.reportError(view.error);
        setCurrent((last) => ({
          ...(last?.view?.application.id === id ? last : {}),
          activity: view.activity,
          failedFor: settings,
          reload: read,
          keepClear: (area) => {
            letGo = keepClear(area);
          },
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
      letGo?.();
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
    retry: failed ? <RetryRead {...{ reload, retrying }} keepClear={current?.keepClear} /> : null,
    // A pick changes the settings too, and its menu stays open while the agent is read again.
    tools: view !== undefined && !failed,
    off: failed && !retrying ? "unavailable" : refreshing ? "loading" : undefined,
    attach: !view ? "unopened" : view.takesPictures ? "on" : "early",
  } as const;
}

// Links of the reopened header can come up where this button stood, so a second click there does
// nothing until the pointer leaves the place. A press of a key keeps no place clear.
function RetryRead({
  reload,
  retrying,
  keepClear: clear,
}: {
  readonly reload: () => void;
  readonly retrying: boolean;
  readonly keepClear: ((area: DOMRect) => void) | undefined;
}) {
  const { t } = useTranslation();
  const press = ({ detail, currentTarget }: MouseEvent<HTMLElement>) => {
    if (detail !== 0) clear?.(currentTarget.getBoundingClientRect());
    reload();
  };
  return (
    <Button
      icon={RotateCcw}
      data-part="retry-workspace"
      aria-busy={retrying}
      aria-disabled={retrying}
      onClick={retrying ? undefined : press}
    >
      {t("workspace.reload")}
    </Button>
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
            sticky
            onPick={(change) =>
              keptPick(state, () => window.applycalm.pickJobAgent({ application: id, ...change }))
            }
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
export const reviewOf = (view: JobView | undefined) => ({
  offered: offeredBy(view),
  revision: view?.tailored?.revision,
  proposal: proposalOf(view?.runs.flatMap((run) => run.events) ?? []),
  off: turnedOff(view),
  takesComments: view !== undefined && workOnIn(view),
  ownGoes: view?.tailored?.original?.goes,
});

export function useLiveApplication(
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

/** How far the turn at work has come with the stop it was told of. */
const stopOf = (turn: Pick<JobActivity, "stopping" | "ignoresStop"> | null | undefined) => ({
  stopping: turn?.stopping === true,
  ignoresStop: turn?.ignoresStop === true,
});

interface PaneProps extends Omit<LiveWorkspaceProps, "route"> {
  readonly job: ReturnType<typeof useJob>;
  readonly application: Application | undefined;
  readonly preview: ReturnType<typeof useAttachmentDialogs>;
}

/** What the agent pane holds: the header, and under it the feed with its message box or the side chat. */
function LiveAgentPane({ id, state, job, application, preview }: PaneProps) {
  const { view, activity, retry, off, attach, tools } = job;
  const turn = activity === undefined ? view : activity;
  const { settings } = state;
  return (
    <AgentPane>
      {application === undefined ? null : <AgentHeader application={application} retry={retry} />}
      <SideRoom application={id} {...{ view, settings }} waiting={application?.waiting}>
        {application === undefined ? (
          <UnopenedJob id={id} retry={retry} />
        ) : (
          <Feed key={id} application={application} />
        )}
        <WaitingNotice application={id} />
        <ForkNotice application={application} />
        <QueuedComposer
          application={id}
          view={view}
          settings={settings}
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
          tools={view && tools ? <LiveTools id={id} view={view} state={state} /> : null}
        />
      </SideRoom>
    </AgentPane>
  );
}

/** What the browser's empty tab offers to open: the job's link, or its form on a confirmed site. */
const pagesOf = (view: JobView, { site, siteConfirmed }: Application): JobPages => ({
  job: view.application.sourceUrl !== null,
  form: siteConfirmed && site !== undefined,
  busy: view.working || view.goingOn,
});

/** The Workspace of an application a job link started, with its feed and the real tab. */
export function LiveWorkspace({ route, id, state }: LiveWorkspaceProps) {
  const job = useJob(id, state.settings);
  const { view, activity, reload, attach, off } = job;
  const application = useLiveApplication(job, state.settings);
  const covered = useContext(CoveredContext);
  const preview = useAttachmentDialogs();
  const dialogs = useOpenDialogs();
  const twoModels = useTwoModels(view, state.settings);
  const questions = useSideChat(id);
  const [{ deleting = false }] = useKept(sides, id);
  const handBack = activity === undefined && application?.handBack === true;
  const refills = application !== undefined && fillsAgain(application);
  const actions = useRunActionsFor(id, view, handBack, { attach, off, open: preview.open });
  const review = useMemo(() => reviewOf(view), [view]);
  const keep = useCvKeepOf(id, review, reload);
  return (
    <RunActionsContext value={actions}>
      <CvKeepContext value={keep}>
        <DraftOwnerContext value={id}>
          <CoveredContext value={covered || preview.covered || dialogs.covered || deleting}>
            <AppFrame screen={route} current="workspace" openId={id} state={state}>
              <SideChatContext value={questions}>
                <DialogOpenContext value={dialogs.opens}>
                  <TwoModelsContext value={twoModels}>
                    <Comparing key={id} application={id}>
                      <LiveAgentPane {...{ id, state, job, application, preview }} />
                    </Comparing>
                  </TwoModelsContext>
                </DialogOpenContext>
              </SideChatContext>
              <DialogOpenContext value={dialogs.opens}>
                <LiveBrowserPane
                  settings={state.settings}
                  application={id}
                  handBack={handBack}
                  refills={refills}
                  opens={view && application && pagesOf(view, application)}
                />
              </DialogOpenContext>
            </AppFrame>
          </CoveredContext>
          <AttachmentPreview preview={preview.shown} onClose={preview.close} />
        </DraftOwnerContext>
      </CvKeepContext>
    </RunActionsContext>
  );
}
