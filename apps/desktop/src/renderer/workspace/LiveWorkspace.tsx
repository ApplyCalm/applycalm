import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { JobView } from "../../shared/job.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AgentHeader } from "./AgentHeader.tsx";
import { Composer } from "./Composer.tsx";
import { Feed } from "./Feed.tsx";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { applicationOf } from "./live-job.ts";
import { type FitPick, FitPickContext, type RunActions, RunActionsContext } from "./run-actions.ts";

/** Application `id` and its runs, read again each time the main process says its feed changed. */
function useJob(id: string): JobView | undefined {
  const [view, setView] = useState<JobView>();
  useEffect(() => {
    let current = true;
    const read = async () => {
      const job = await window.applycalm.getJob(id);
      if (current) setView(job);
    };
    void read();
    const stop = window.applycalm.onJobChanged((changed) => {
      if (changed === id) void read();
    });
    return () => {
      current = false;
      stop();
    };
  }, [id]);
  return view;
}

// While a turn works, its line counts the seconds, as the approved run shows them.
function useNow(ticking: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

const actionsFor = (application: string): RunActions => ({
  answerSite: (domain, confirmed) => {
    void window.applycalm.answerSite({ application, domain, confirmed });
  },
  tryAgain: () => {
    void window.applycalm.tryJobAgain(application);
  },
  sendToProvider: () => {
    void window.applycalm.confirmJobProvider(application);
  },
  chooseCv: (cv) => {
    void window.applycalm.chooseCv({ application, cv });
  },
  skip: () => {
    void window.applycalm.skipJob(application);
  },
});

/** The CV picked on application `id`'s fit card, which the card and the header share. */
function useFitPickOf(id: string): FitPick {
  const [picked, setPicked] = useState<{ readonly application: string; readonly cv: string }>();
  return useMemo(
    () => ({
      picked: picked?.application === id ? picked.cv : undefined,
      pick: (cv) => setPicked({ application: id, cv }),
    }),
    [id, picked],
  );
}

interface LiveWorkspaceProps {
  readonly route: string;
  readonly id: string;
  readonly state: SettingsState;
}

/** The Workspace of an application a job link started: its run's feed and the real tab. */
export function LiveWorkspace({ route, id, state }: LiveWorkspaceProps) {
  const { t } = useTranslation();
  const view = useJob(id);
  const now = useNow(view?.working === true);
  const actions = useMemo(() => actionsFor(id), [id]);
  const pick = useFitPickOf(id);
  const application =
    view === undefined ? undefined : applicationOf(view, t("start.newApplication"), now);
  return (
    <RunActionsContext value={actions}>
      <FitPickContext value={pick}>
        <AppFrame screen={route} current="workspace" openId={id} state={state}>
          <div
            data-part="agent"
            className="flex w-agent-narrow shrink-0 flex-col border-e border-line wide:w-agent"
          >
            {application === undefined ? (
              <div className="flex-1" />
            ) : (
              <>
                <AgentHeader application={application} />
                <Feed key={id} application={application} />
              </>
            )}
            <Composer
              working={view?.working === true}
              off
              onStop={() => {
                void window.applycalm.stopJob(id);
              }}
            />
          </div>
          <LiveBrowserPane agent={view?.working === true} />
        </AppFrame>
      </FitPickContext>
    </RunActionsContext>
  );
}
