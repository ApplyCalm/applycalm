import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AnswersPages } from "../answers/AnswersPages.tsx";
import { SavedAnswers } from "../answers/SavedAnswers.tsx";
import { Applications } from "../applications/Applications.tsx";
import { ImportPage } from "../cv-import/ImportPage.tsx";
import type { ImportView } from "../cv-import/view.ts";
import { CvForm } from "../cvs/CvForm.tsx";
import { Cvs } from "../cvs/Cvs.tsx";
import { CoveredContext } from "../frame/covered.ts";
import { NO_SAVES, ProfilePages } from "../profile/ProfilePages.tsx";
import { ReportDialog } from "../report/ReportDialog.tsx";
import type { Listed, Profile as ProfileData } from "./model.ts";
import type { SettingsState } from "../use-settings.ts";
import { NewWorkspace } from "../workspace/NewWorkspace.tsx";
import { Workspace } from "../workspace/Workspace.tsx";
import { FIRST_RUN, type FrameData, FrameDataContext } from "../frame/frame-data.ts";
import { AboutSettings } from "../settings/AboutSettings.tsx";
import { AdvancedSettings } from "../settings/AdvancedSettings.tsx";
import { Sites } from "../settings/BrowserSettings.tsx";
import { Organization } from "../settings/ManagedPolicy.tsx";
import { type DataActions, DataSettings } from "../settings/DataSettings.tsx";
import { type OutsideActions, OutsideAgents } from "../settings/outside/OutsideAgents.tsx";
import { type PhoneActions, Phones } from "../settings/phones/Phones.tsx";
import { sectionInRoute } from "../settings/sections.ts";
import { SettingsContent } from "../settings/SettingsContent.tsx";
import { SettingsWindow } from "../settings/SettingsWindow.tsx";
import { UsagePage } from "../settings/usage/UsagePage.tsx";
import { SETUPS } from "./data/setups.ts";
import { CODEX_WORK, usageAt } from "./data/usage.ts";
import { missingAt, NotDrawn, pageOf } from "./NotDrawn.tsx";
import { PreviewProviders } from "./PreviewProviders.tsx";
import {
  EDITED_ENTRY,
  FILES,
  OTHER_PROVIDER,
  PROBLEM_FILES,
  READY_FILES,
  NO_NAME_REVIEW,
  REVIEW,
} from "./data/import.ts";
import { MADE_UP_UPDATE, updateView } from "./data/app-update.ts";
import { SAVED_ANSWERS } from "./data/answers.ts";
import { ERRORS } from "./data/errors.ts";
import { previewCvsView, previewCvToEdit } from "./data/cvs-view.ts";
import { APPLICATIONS, NOW, PERSON, SETTLED, WORKING_ON } from "./data/index.ts";
import { findKept } from "./data/others.ts";
import { OUTSIDE_JOB, outsideView } from "./data/outside-agents.ts";
import { phonesView } from "./data/phones.ts";
import { EMPTY_PROFILE, PROFILE } from "./data/profile.ts";
import { LISTS, POLICY, SITES } from "./data/sites.ts";

interface PreviewProps {
  readonly route: string;
  readonly state: SettingsState;
}

/** A preview page of made-up data: its whole address, and the parts that name the page. */
type MadeUpProps = PreviewProps & { readonly path: readonly string[] };

/** An application in progress opens in the Workspace, and any other in its record. */
function previewHref(application: Listed): string {
  const working = [...WORKING_ON, ...SETTLED].some((candidate) => candidate.id === application.id);
  return `#preview/${working ? "workspace" : "applications"}/${application.id}`;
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
function PreviewAnswers({ route, path: whole, state }: MadeUpProps) {
  const path = whole.slice(1);
  const [id] = path;
  if (id === "failed")
    return <SavedAnswers route={route} state={state} answers={undefined} readAgain={reads} />;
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
  stopping: { step: "reading", files: FILES, stopping: true },
  halted: { step: "ready", files: READY_FILES, stopped: true },
  opening: { step: "ready", files: READY_FILES, opening: true },
  "opening-first": { step: "choose", opening: true },
  provider: { step: "provider", files: READY_FILES, provider: OTHER_PROVIDER },
  refused: { step: "refused", files: READY_FILES, reason: "signedOut" },
  stopped: {
    step: "refused",
    files: READY_FILES,
    reason: "cliFailed",
    stoppedAt: "startup",
    ran: { cli: "claude" },
  },
  nothing: { step: "nothing", files: READY_FILES },
  changed: { step: "agentChanged", files: READY_FILES },
  unread: { step: "unread" },
  review: { step: "review", id: 1, review: REVIEW, values: {}, leftOut: [] },
  edit: { step: "review", id: 1, review: REVIEW, values: {}, leftOut: [] },
  saving: {
    step: "review",
    id: 1,
    review: REVIEW,
    values: {},
    leftOut: ["notes.pages"],
    saving: true,
  },
  "no-name": { step: "review", id: 1, review: NO_NAME_REVIEW, values: {}, leftOut: [] },
  failed: { step: "failed", files: READY_FILES },
};

function PreviewImport({ route, path, state }: MadeUpProps) {
  const [, , part] = path;
  return (
    <ImportPage
      route={route}
      view={(part === undefined ? undefined : IMPORT_VIEWS[part]) ?? { step: "choose" }}
      opened={part === "edit" ? EDITED_ENTRY : undefined}
      state={state}
    />
  );
}

/** The CVs page on Maya's CVs. The view stays the same object while the address does. */
function PreviewCvs({ route, path, state }: MadeUpProps) {
  const { i18n } = useTranslation();
  const [, id, part, asked] = path;
  const view = useMemo(
    () => previewCvsView(id, (language) => i18n.getFixedT(language)),
    [id, i18n],
  );
  const edited = useMemo(
    () =>
      part === "edit" ? previewCvToEdit(id, (language) => i18n.getFixedT(language)) : undefined,
    [part, id, i18n],
  );
  if (edited !== undefined)
    return (
      <CvForm
        key={route}
        route={route}
        cv={edited}
        state={state}
        save={undefined}
        remove={undefined}
        asked={asked === "remove"}
      />
    );
  return <Cvs route={route} view={view} now={NOW} state={state} />;
}

/**
 * The Applications page on made-up data, with the record of the application the address names,
 * and with the CV it sent shown when "cv" comes after it.
 */
function PreviewApplications({ route, path, state }: MadeUpProps) {
  const { i18n } = useTranslation();
  const [, id, part] = path;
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

const keep = (): void => undefined;
const reads = (): Promise<void> => Promise.resolve();
const SITE_CALLS = { onRevoke: keep, onForget: keep, onReadAgain: reads, revokeFailed: false };

/** Your data's buttons in the preview: the export is cancelled and nothing is copied. */
const MADE_UP_DATA: DataActions = {
  exportWorkspace: () => Promise.resolve({ kind: "cancelled" }),
  chooseBackup: () => Promise.resolve({ kind: "cancelled" }),
  restoreBackup: () => Promise.resolve(),
  copyDiagnostics: () => Promise.resolve(""),
  countsToday: () => Promise.resolve(null),
};

/** Phones' buttons in the preview, which change nothing. */
const MADE_UP_PHONES: PhoneActions = {
  turnPhoneAccess: () => Promise.resolve(),
  turnPhonesAway: () => Promise.resolve(),
  otherPhonePort: () => Promise.resolve(),
  showPhoneCode: () => Promise.resolve(),
  stopPairing: () => Promise.resolve(),
  answerPhone: () => Promise.resolve(),
  removePhone: () => Promise.resolve(),
  openTailscalePage: () => Promise.resolve(true),
};
/** Nothing changes in the preview, so a look finds the same. */
const LOOKS = () => Promise.resolve();

/** Outside agents' buttons in the preview, which change nothing. */
const MADE_UP_OUTSIDE: OutsideActions = {
  turnOutsideAgents: () => Promise.resolve(),
  otherOutsidePort: () => Promise.resolve(),
  revokeOutsideKey: () => Promise.resolve(),
};

/** The person's settings as they are, with a choice that saves nothing. */
const unsaved = (state: SettingsState): SettingsState => ({
  ...state,
  choose: keep,
  saveWith: () => Promise.resolve(false),
});

/** The sites of Settings' Browser. A first run's has none, and no organisation set it up. */
function PreviewSites({ first }: { readonly first: boolean }) {
  if (first) return <Sites view={{ sites: [], lists: [] }} {...SITE_CALLS} />;
  return (
    <>
      <Organization policy={POLICY} onHelp={() => Promise.resolve(true)} />
      <Sites view={{ sites: SITES, lists: LISTS }} {...SITE_CALLS} />
    </>
  );
}

/**
 * Settings on made-up data, over the page of a new application. A first run's has no provider
 * set up and no confirmed site.
 */
function PreviewSettings({ route, state, first }: PreviewProps & { readonly first: boolean }) {
  const behind = first ? "first" : "workspace/new";
  const section = sectionInRoute(route);
  const phonesState = /^settings\/phones\/(.+)$/.exec(route)?.[1];
  const updateState = /^settings\/about\/(.+)$/.exec(route)?.[1];
  const outsideState = /^settings\/outside\/(.+)$/.exec(route)?.[1];
  return (
    <>
      <CoveredContext value>
        <NewWorkspace route={behind} state={state} />
      </CoveredContext>
      <SettingsWindow
        route={route}
        section={section}
        setAside={undefined}
        onClose={() => {
          location.hash = `#preview/${behind}`;
        }}
      >
        <SettingsContent
          section={section}
          stateOf={(part) => (part === "general" ? state : { ...state, saveFailed: false })}
          providers={<PreviewProviders route={route} first={first} />}
          usage={
            <UsagePage
              visible={section === "usage"}
              settings={{ ...state.settings, codexAccounts: [CODEX_WORK], setups: SETUPS }}
              actions={usageAt(route, first)}
            />
          }
          sites={<PreviewSites first={first} />}
          phones={
            <Phones
              visible
              view={phonesView(phonesState, first)}
              old={false}
              codeEnded={phonesState === "ended"}
              actions={MADE_UP_PHONES}
              look={LOOKS}
            />
          }
          outside={
            <OutsideAgents view={outsideView(outsideState, first)} actions={MADE_UP_OUTSIDE} />
          }
          data={<DataSettings actions={MADE_UP_DATA} state={unsaved(state)} />}
          advanced={
            // Each address draws its own first state, as a visit to it alone does.
            <AdvancedSettings
              key={route}
              stateOf={() => unsaved(state)}
              visible={false}
              testCollector={() => Promise.resolve({ kind: "connected", ms: 12 })}
              warning={route.endsWith("/warning")}
            />
          }
          about={<AboutSettings update={updateView(updateState)} actions={MADE_UP_UPDATE} />}
        />
      </SettingsWindow>
    </>
  );
}

function MadeUpPage({ route, path, state }: MadeUpProps) {
  const { t } = useTranslation();
  const [page, id, part] = path;
  const missing = missingAt(path, t);
  if (missing !== undefined) return <NotDrawn route={route} {...missing} state={state} />;
  if (page === "cv" && id === "import")
    return <PreviewImport route={route} path={path} state={state} />;
  // Each drawing starts its message box afresh, as those of an application do.
  if (page === "workspace" && id === "new")
    return <NewWorkspace key={route} route={route} state={state} />;
  if (page === "workspace")
    return <Workspace route={route} openId={id} variant={part} state={state} />;
  if (page === "applications")
    return <PreviewApplications route={route} path={path} state={state} />;
  if (page === "profile") return <ProfilePage route={route} state={state} profile={PROFILE} />;
  if (page === "answers") return <PreviewAnswers route={route} path={path} state={state} />;
  if (page === "cv") return <PreviewCvs route={route} path={path} state={state} />;
  if (page === "settings") return <PreviewSettings route={route} state={state} first={false} />;
  return <NotDrawn route={route} {...pageOf(t, "workspace")} state={state} />;
}

/** A first run: no application and no profile yet. */
function FirstRun({ route, path, state }: MadeUpProps) {
  const { t } = useTranslation();
  const [id, part] = path;
  const missing = missingAt(path, t);
  if (missing !== undefined) return <NotDrawn route={route} {...missing} state={state} />;
  if (id === "settings") return <PreviewSettings route={route} state={state} first />;
  if (id === "profile") return <ProfilePage route={route} state={state} profile={EMPTY_PROFILE} />;
  // The later steps are drawn on Maya's CVs, which a first run does not have.
  if (id === "cv" && part === "import")
    return <PreviewImport route={route} path={["cv", "import"]} state={state} />;
  if (id === "cv") return <PreviewCvs route={route} path={["cv", "empty"]} state={state} />;
  if (id === "applications")
    return (
      <Applications route={route} applications={[]} now={NOW} hrefOf={previewHref} state={state} />
    );
  if (id === "answers") return <SavedAnswers route={route} state={state} answers={[]} />;
  return <NewWorkspace route={route} state={state} />;
}

const MADE_UP: FrameData = {
  workingOn: WORKING_ON,
  person: PERSON,
  base: "#preview/",
  now: NOW,
  errors: undefined,
};
const FIRST_RUN_PREVIEW: FrameData = { ...FIRST_RUN, base: "#preview/first/" };

/** Report a problem over the page at `path`. Settings brings a dialog of its own. */
const reportOver = (path: readonly string[]) => (path[0] === "settings" ? null : <ReportDialog />);

/**
 * The preview pages of DESIGN.md step 4, on made-up data, and under first/ the pages of a first
 * run. Under error/, errors/ or error-lost/ a page shows the errors nothing caught. Step 7 deletes
 * them.
 */
export function Preview({ route, state }: PreviewProps) {
  const [first = "", ...rest] = route.split("/");
  if (first === "first")
    return (
      <FrameDataContext value={FIRST_RUN_PREVIEW}>
        <FirstRun route={route} path={rest} state={state} />
        {reportOver(rest)}
      </FrameDataContext>
    );
  const seen = ERRORS[first];
  const errors = seen === undefined ? undefined : { seen, showFile: undefined, dismiss: undefined };
  const outside =
    route === "workspace/new/outside" ? { job: OUTSIDE_JOB, answer: undefined } : undefined;
  const step = /^workspace\/new\/update-(.+)$/.exec(route)?.[1];
  const update = step === undefined ? undefined : updateView(step);
  const path = seen === undefined ? [first, ...rest] : rest;
  return (
    <FrameDataContext value={{ ...MADE_UP, errors, outside, update }}>
      <MadeUpPage route={route} path={path} state={state} />
      {reportOver(path)}
    </FrameDataContext>
  );
}
