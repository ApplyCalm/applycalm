import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import { Applications } from "../applications/Applications.tsx";
import { Cvs } from "../cvs/Cvs.tsx";
import { AppFrame, type Destination, destinationName } from "../frame/AppFrame.tsx";
import { EntryForm } from "../profile/EntryForm.tsx";
import { Profile } from "../profile/Profile.tsx";
import type { SettingsState } from "../use-settings.ts";
import { NewWorkspace } from "../workspace/NewWorkspace.tsx";
import { Workspace } from "../workspace/Workspace.tsx";
import { findEntry } from "./data/profile.ts";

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

/** My profile, or one of its entries open in the form. */
function ProfilePage({ route, id, state }: PreviewProps & { readonly id: string | undefined }) {
  const found = id === undefined ? undefined : findEntry(id);
  if (found === undefined) return <Profile route={route} state={state} />;
  return <EntryForm route={route} job={found.job} entry={found.entry} state={state} />;
}

/** The preview pages of DESIGN.md step 4, on made-up data. Step 7 deletes them. */
export function Preview({ route, state }: PreviewProps) {
  const [page, id] = route.split("/");
  if (page === "workspace" && id === "new") return <NewWorkspace route={route} state={state} />;
  if (page === "workspace") return <Workspace route={route} openId={id} state={state} />;
  if (page === "applications") return <Applications route={route} selectedId={id} state={state} />;
  if (page === "profile") return <ProfilePage route={route} id={id} state={state} />;
  if (page === "cv") return <Cvs route={route} selectedId={id} state={state} />;
  return <NotDrawn route={route} current={destinationOf(page)} state={state} />;
}
