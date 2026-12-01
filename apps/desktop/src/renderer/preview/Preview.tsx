import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import { Applications } from "../applications/Applications.tsx";
import { Cvs } from "../cvs/Cvs.tsx";
import { AppFrame, type Destination, destinationName } from "../frame/AppFrame.tsx";
import { ContactForm } from "../profile/ContactForm.tsx";
import { EntryForm } from "../profile/EntryForm.tsx";
import { JobForm } from "../profile/JobForm.tsx";
import { Profile } from "../profile/Profile.tsx";
import type { Profile as ProfileData } from "./model.ts";
import type { SettingsState } from "../use-settings.ts";
import { NewWorkspace } from "../workspace/NewWorkspace.tsx";
import { Workspace } from "../workspace/Workspace.tsx";
import { FIRST_RUN, type FrameData, FrameDataContext } from "../frame/frame-data.ts";
import { isNotBuilt, NotBuilt } from "../frame/NotBuilt.tsx";
import { SettingsPage } from "../settings/SettingsPage.tsx";
import { PERSON, WORKING_ON } from "./data/index.ts";
import { EMPTY_PROFILE, findEntry, findJob, PROFILE } from "./data/profile.ts";

interface PreviewProps {
  readonly route: string;
  readonly state: SettingsState;
}

/** A destination whose preview page is not drawn yet, inside the frame. */
function NotDrawn({ route, current, state }: PreviewProps & { readonly current: Destination }) {
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current={current} state={state}>
      <div className="flex flex-1 flex-col">
        <PageHeader title={destinationName(t, current)} />
        <p className="px-4 py-6 text-body text-ink-muted">{t("preview.notDrawn")}</p>
      </div>
    </AppFrame>
  );
}

function destinationOf(page: string | undefined): Destination {
  if (page === "answers") return page;
  return "workspace";
}

/** The address under profile/: a form, a new entry of a job, or an entry open to edit. */
function ProfilePage({ route, state, profile }: PreviewProps & { readonly profile: ProfileData }) {
  const [, id, more] = route.split("/").slice(route.startsWith("first/") ? 1 : 0);
  if (id === "contact")
    return <ContactForm route={route} contact={profile.contact} state={state} />;
  if (id === "new-job") return <JobForm route={route} state={state} />;
  const job = id === undefined ? undefined : findJob(id);
  if (job !== undefined && more === "new")
    return <EntryForm route={route} job={job} entry={undefined} state={state} />;
  const found = id === undefined ? undefined : findEntry(id);
  if (found === undefined) return <Profile route={route} state={state} profile={profile} />;
  return <EntryForm route={route} job={found.job} entry={found.entry} state={state} />;
}

function MadeUpPage({ route, state }: PreviewProps) {
  const [page, id] = route.split("/");
  if (page === "workspace" && id === "new") return <NewWorkspace route={route} state={state} />;
  if (page === "workspace") return <Workspace route={route} openId={id} state={state} />;
  if (page === "applications") return <Applications route={route} selectedId={id} state={state} />;
  if (page === "profile") return <ProfilePage route={route} state={state} profile={PROFILE} />;
  if (page === "cv") return <Cvs route={route} selectedId={id} state={state} />;
  if (page === "settings") return <SettingsPage route={route} state={state} setAside={undefined} />;
  return <NotDrawn route={route} current={destinationOf(page)} state={state} />;
}

/** A first run: no application and no profile yet. */
function FirstRun({ route, state }: PreviewProps) {
  const id = route.split("/")[1];
  if (id === "settings") return <SettingsPage route={route} state={state} setAside={undefined} />;
  if (id === "profile") return <ProfilePage route={route} state={state} profile={EMPTY_PROFILE} />;
  if (isNotBuilt(id)) return <NotBuilt route={route} current={id} state={state} />;
  return <NewWorkspace route={route} state={state} />;
}

const MADE_UP: FrameData = { workingOn: WORKING_ON, person: PERSON, base: "#preview/" };
const FIRST_RUN_PREVIEW: FrameData = { ...FIRST_RUN, base: "#preview/first/" };

/**
 * The preview pages of DESIGN.md step 4, on made-up data, and under first/ the pages of a first
 * run. Step 7 deletes them.
 */
export function Preview({ route, state }: PreviewProps) {
  const firstRun = route.split("/")[0] === "first";
  return (
    <FrameDataContext value={firstRun ? FIRST_RUN_PREVIEW : MADE_UP}>
      {firstRun ? (
        <FirstRun route={route} state={state} />
      ) : (
        <MadeUpPage route={route} state={state} />
      )}
    </FrameDataContext>
  );
}
