// The applications of another computer of the person's (docs/ARCHITECTURE.md §8): all of them, or
// the one that the address names.
import { PageHeader } from "@applycalm/ui";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { SettingsState } from "../use-settings.ts";
import { OtherPage } from "./live/OtherPage.tsx";
import { useOtherComputer, useOtherJob } from "./other-now.ts";
import { isOtherPage, OTHER_ROUTE, otherJobIn, otherJobRoute } from "./other-route.ts";
import { computerTitle, nameIn } from "./other-words.ts";
import { OtherJob } from "./OtherJob.tsx";
import { OtherLists } from "./OtherLists.tsx";
import { NotPaired } from "./Reached.tsx";

interface PageProps extends Pick<ComponentProps<typeof PageHeader>, "title" | "parent"> {
  readonly children: ReactNode;
}

function Page({ children, ...header }: PageProps) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageHeader {...header} />
      <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
        <div data-part="other-computer" className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
          {children}
        </div>
      </div>
    </div>
  );
}

interface JobPageProps {
  readonly application: string;
  readonly view: PairedComputer;
}

/** The page that application has open there, over the whole of this one. */
function LivePage({ application, view }: JobPageProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const now = useOtherJob(application);
  const name = now.job?.role ?? now.job?.company ?? t("other.application");
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageHeader
        title={t("other.page.title", { computer: nameIn(t, view) })}
        parent={{ name, href: `${base}${otherJobRoute(application)}` }}
      />
      <OtherPage {...{ application, view, now }} />
    </div>
  );
}

function JobPage({ application, view }: JobPageProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const now = useOtherJob(application);
  const { job } = now;
  const title =
    job === undefined
      ? t("other.application")
      : (job.role ?? job.company ?? t("start.newApplication"));
  const parent = { name: computerTitle(t, view), href: `${base}${OTHER_ROUTE}` };
  return (
    <Page title={title} parent={parent}>
      <OtherJob {...{ application, view, now }} />
    </Page>
  );
}

interface OtherScreenProps {
  readonly route: string;
  readonly state: SettingsState;
}

export function OtherScreen({ route, state }: OtherScreenProps) {
  const { t } = useTranslation();
  const view = useOtherComputer();
  const application = otherJobIn(route);
  const Shown = isOtherPage(route) ? LivePage : JobPage;
  return (
    <AppFrame screen={route} current="other" state={state}>
      {view.state === "paired" && application !== undefined ? (
        <Shown key={application} application={application} view={view} />
      ) : (
        <Page title={computerTitle(t, view)}>
          {view.state === "paired" ? <OtherLists view={view} /> : <NotPaired view={view} />}
        </Page>
      )}
    </AppFrame>
  );
}
