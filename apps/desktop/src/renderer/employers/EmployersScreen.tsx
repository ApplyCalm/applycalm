// The employers the person follows and the new jobs on their public job lists, under Applications
// (ROADMAP, Phase 5; ARCHITECTURE §6.4). Drawn on 2026-12-23, and the owner has not seen it.
import { Button, PageHeader } from "@applycalm/ui";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { SaveNotice } from "../frame/SaveNotice.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import type { SettingsState } from "../use-settings.ts";
import { FollowDialog } from "./EmployerDialogs.tsx";
import { EmployerJobs, type JobActions } from "./EmployerJobs.tsx";
import { EMPLOYERS_ROUTE, type Followed, useFollowed } from "./use-followed.ts";

type Failed = "start" | "save" | undefined;

/** What the buttons of the rows do. A change that could not be made says so over the page. */
function useJobActions(onStopped: () => void): JobActions & {
  readonly failed: Failed;
  readonly dismissFailed: () => void;
} {
  const [starting, setStarting] = useState<string>();
  const [failed, setFailed] = useState<Failed>();
  const start = async (job: string) => {
    setStarting(job);
    try {
      const started = await window.applycalm.startFoundJob(job);
      // The person may have gone to another page while the application started.
      if (started.kind === "started" && location.hash === `#${EMPLOYERS_ROUTE}`)
        location.hash = `#workspace/${started.application}`;
    } catch (error) {
      console.error(error);
      setFailed("start");
    } finally {
      setStarting(undefined);
    }
  };
  const save = async (change: Promise<void>, onSaved?: () => void) => {
    try {
      await change;
      onSaved?.();
    } catch (error) {
      console.error(error);
      setFailed("save");
    }
  };
  return {
    starting,
    failed,
    dismissFailed: () => setFailed(undefined),
    onStart: (job) => void start(job),
    onDismiss: (job) => void save(window.applycalm.dismissFoundJob(job)),
    onStop: (employer) => void save(window.applycalm.stopFollowing(employer), onStopped),
  };
}

function Employers({
  followed,
  again,
  actions,
}: {
  readonly followed: Followed;
  readonly again: () => Promise<void>;
  readonly actions: JobActions;
}) {
  const { t } = useTranslation();
  if ("failed" in followed) return <ReadFailed words={t("employers.readFailed")} again={again} />;
  const { employers } = followed;
  if (employers.length === 0)
    return (
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium">{t("employers.none")}</p>
        <p className="text-body text-ink-muted">{t("employers.noneHint")}</p>
        <p className="text-body text-ink-muted">{t("employers.intro")}</p>
      </div>
    );
  return (
    <>
      <p className="text-body text-ink-muted">{t("employers.intro")}</p>
      {employers.map((employer) => (
        <EmployerJobs key={employer.id} employer={employer} actions={actions} />
      ))}
    </>
  );
}

export function EmployersScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const { t } = useTranslation();
  const { followed, again } = useFollowed();
  const follow = useRef<HTMLButtonElement>(null);
  // The button that was pressed goes with its employer, so the keyboard gets the page's own.
  const actions = useJobActions(() => follow.current?.focus());
  const [asked, setAsked] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  // An employer just followed stands first.
  const showFirst = () => page.current?.scrollTo({ top: 0 });
  return (
    <AppFrame screen={route} current="applications" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader
          title={t("employers.title")}
          parent={{ name: t("frame.applications"), href: "#applications" }}
        >
          <Button
            ref={follow}
            kind="main"
            icon={Plus}
            aria-haspopup="dialog"
            onClick={() => setAsked(true)}
          >
            {t("employers.follow")}
          </Button>
        </PageHeader>
        {actions.failed === undefined ? null : (
          <SaveNotice onDismiss={actions.dismissFailed}>
            {actions.failed === "start" ? t("employers.startFailed") : t("employers.failed")}
          </SaveNotice>
        )}
        <div ref={page} className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6">
            {followed === undefined ? null : <Employers {...{ followed, again, actions }} />}
          </div>
        </div>
      </div>
      {asked ? <FollowDialog onClose={() => setAsked(false)} onFollowed={showFirst} /> : null}
    </AppFrame>
  );
}
