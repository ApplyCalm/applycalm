import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import { AnswersPages } from "../answers/AnswersPages.tsx";
import { SavedAnswers } from "../answers/SavedAnswers.tsx";
import { Applications } from "../applications/Applications.tsx";
import { ImportPage } from "../cv-import/ImportPage.tsx";
import type { ImportView } from "../cv-import/view.ts";
import { Cvs } from "../cvs/Cvs.tsx";
import { AppFrame, type Destination, destinationName } from "../frame/AppFrame.tsx";
import { NO_SAVES, ProfilePages } from "../profile/ProfilePages.tsx";
import type { Listed, Profile as ProfileData } from "./model.ts";
import type { SettingsState } from "../use-settings.ts";
import { NewWorkspace } from "../workspace/NewWorkspace.tsx";
import { Workspace } from "../workspace/Workspace.tsx";
import { FIRST_RUN, type FrameData, FrameDataContext } from "../frame/frame-data.ts";
import { SettingsPage } from "../settings/SettingsPage.tsx";
import {
  CODEX_VERSION,
  EDITED_ENTRY,
  FILES,
  OTHER_PROVIDER,
  PROBLEM_FILES,
  READY_FILES,
  NO_NAME_REVIEW,
  REVIEW,
} from "./data/import.ts";
import { SAVED_ANSWERS } from "./data/answers.ts";
import { previewCvsView } from "./data/cvs-view.ts";
import { APPLICATIONS, NOW, PERSON, SETTLED, WORKING_ON } from "./data/index.ts";
import { findKept } from "./data/others.ts";
import { EMPTY_PROFILE, PROFILE } from "./data/profile.ts";

interface PreviewProps {
  readonly route: string;
  readonly state: SettingsState;
}

/** An application in progress opens in the Workspace, and any other in its record. */
function previewHref(application: Listed): string {
  const working = [...WORKING_ON, ...SETTLED].some((candidate) => candidate.id === application.id);
  return `#preview/${working ? "workspace" : "applications"}/${application.id}`;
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

/** My profile on made-up data, or a first run's empty one, with the address after "profile/". */
function ProfilePage({ route, state, profile }: PreviewProps & { readonly profile: ProfileData }) {
  const parts = route.split("/");
  const path = parts.slice(parts.indexOf("profile") + 1);
  return (
    <ProfilePages route={route} path={path} state={state} profile={profile} saves={NO_SAVES} />
  );
}

/** The searches drawn on Saved answers: one some answers hold, and one none holds. */
const SEARCHES: Readonly<Record<string, string>> = { search: "week", none: "pension" };

/**
 * Saved answers on Maya's answers, by the address after "answers/": a search, the answers not
 * read, or an answer's form with "remove" for its dialog.
 */
function PreviewAnswers({ route, state }: PreviewProps) {
  const path = route.split("/").slice(1);
  const [id] = path;
  if (id === "failed")
    return <SavedAnswers route={route} state={state} answers={undefined} readFailed />;
  const query = (id === undefined ? undefined : SEARCHES[id]) ?? "";
  return (
    <AnswersPages
      route={route}
      path={path}
      state={state}
      answers={SAVED_ANSWERS}
      saves={{ edit: undefined, remove: undefined }}
      query={query}
    />
  );
}

/** Each step of CV import on made-up data, by the address after "cv/import/". */
const IMPORT_VIEWS: Readonly<Record<string, ImportView>> = {
  ready: { step: "ready", files: READY_FILES },
  problems: { step: "ready", files: PROBLEM_FILES },
  reading: { step: "reading", files: FILES },
  provider: { step: "provider", files: READY_FILES, provider: OTHER_PROVIDER },
  refused: { step: "refused", files: READY_FILES, reason: "signedOut", version: CODEX_VERSION },
  nothing: { step: "nothing", files: READY_FILES },
  review: { step: "review", review: REVIEW },
  edit: { step: "review", review: REVIEW },
  "no-name": { step: "review", review: NO_NAME_REVIEW },
  failed: { step: "failed", files: READY_FILES },
};

function importView(part: string | undefined): ImportView {
  return (part === undefined ? undefined : IMPORT_VIEWS[part]) ?? { step: "choose" };
}

/** The CVs page on Maya's CVs. The view stays the same object while the address does. */
function PreviewCvs({ route, id, state }: PreviewProps & { readonly id: string | undefined }) {
  const { i18n } = useTranslation();
  const view = useMemo(
    () => previewCvsView(id, (language) => i18n.getFixedT(language)),
    [id, i18n],
  );
  return <Cvs route={route} view={view} now={NOW} state={state} />;
}

/**
 * The Applications page on made-up data, with the record of the application the address names,
 * and with the CV it sent shown when "cv" comes after it.
 */
function PreviewApplications({ route, state }: PreviewProps) {
  const { i18n } = useTranslation();
  const [, id, part] = route.split("/");
  const read = useCallback(
    async (application: string) => {
      const from = findKept(application)?.cv?.from;
      const wordsIn = (language: "en" | "ar") => i18n.getFixedT(language);
      const open = from === undefined ? undefined : previewCvsView(from, wordsIn).open;
      if (open === undefined) throw new Error(`The preview's ${application} sent no CV`);
      return open.printable;
    },
    [i18n],
  );
  return (
    <Applications
      route={route}
      applications={APPLICATIONS}
      now={NOW}
      selectedId={id}
      kept={findKept(id)}
      savedCv={{ read, shown: part === "cv" }}
      hrefOf={previewHref}
      state={state}
    />
  );
}

function MadeUpPage({ route, state }: PreviewProps) {
  const [page, id, part] = route.split("/");
  if (page === "cv" && id === "import") {
    return (
      <ImportPage
        route={route}
        view={importView(part)}
        opened={part === "edit" ? EDITED_ENTRY : undefined}
        state={state}
      />
    );
  }
  if (page === "workspace" && id === "new") return <NewWorkspace route={route} state={state} />;
  if (page === "workspace")
    return <Workspace route={route} openId={id} variant={part} state={state} />;
  if (page === "applications") return <PreviewApplications route={route} state={state} />;
  if (page === "profile") return <ProfilePage route={route} state={state} profile={PROFILE} />;
  if (page === "answers") return <PreviewAnswers route={route} state={state} />;
  if (page === "cv") return <PreviewCvs route={route} id={id} state={state} />;
  if (page === "settings") return <SettingsPage route={route} state={state} setAside={undefined} />;
  return <NotDrawn route={route} current="workspace" state={state} />;
}

/** A first run: no application and no profile yet. */
function FirstRun({ route, state }: PreviewProps) {
  const id = route.split("/")[1];
  if (id === "settings") return <SettingsPage route={route} state={state} setAside={undefined} />;
  if (id === "profile") return <ProfilePage route={route} state={state} profile={EMPTY_PROFILE} />;
  if (id === "cv") return <PreviewCvs route={route} id="empty" state={state} />;
  if (id === "applications")
    return (
      <Applications route={route} applications={[]} now={NOW} hrefOf={previewHref} state={state} />
    );
  if (id === "answers") return <SavedAnswers route={route} state={state} answers={[]} />;
  return <NewWorkspace route={route} state={state} />;
}

const MADE_UP: FrameData = { workingOn: WORKING_ON, person: PERSON, base: "#preview/", now: NOW };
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
