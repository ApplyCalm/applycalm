import { DirectionProvider } from "@base-ui/react/direction-provider";
import { type ReactNode, use, useEffect, useMemo, useRef, useState } from "react";
import { choicesOf } from "../shared/choices.ts";
import type { MenuModels } from "../shared/menu-models.ts";
import { directionOf, type Settings } from "../shared/settings.ts";
import { ChoicesContext } from "./choices.ts";
import { defaultModels, menuChange, MenuModelsContext, typedModels } from "./menu-models.ts";
import { AnswersScreen } from "./answers/AnswersScreen.tsx";
import { ApplicationsScreen } from "./applications/ApplicationsScreen.tsx";
import { searchOfNew } from "./applications/search-route.ts";
import { EmployersScreen } from "./employers/EmployersScreen.tsx";
import { EMPLOYERS_ROUTE } from "./employers/use-followed.ts";
import { isBuild } from "./cv-build/build-route.ts";
import { BuildScreen } from "./cv-build/BuildScreen.tsx";
import { ImportScreen } from "./cv-import/ImportScreen.tsx";
import { useImportStatus } from "./cv-import/use-import-status.ts";
import { CvFormScreen } from "./cvs/CvFormScreen.tsx";
import { CvsScreen } from "./cvs/CvsScreen.tsx";
import { CommandDismissed, CoveredContext, useCommandCover } from "./frame/covered.ts";
import { FindRequest, findRequests } from "./frame/find-request.ts";
import { UndoVoice } from "./frame/UndoVoice.tsx";
import { FloatingTab } from "./frame/FloatingTab.tsx";
import { FIRST_RUN, FrameDataContext, useFrameData } from "./frame/frame-data.ts";
import { type PageAddress, PageAddressContext } from "./frame/page-address.ts";
import type { JobFailure } from "./frame/save-failure.ts";
import { useAppUpdate } from "./frame/use-app-update.ts";
import { useErrors } from "./frame/use-errors.ts";
import { useKeptWorkspace } from "./frame/use-kept-workspace.ts";
import { useJobLink } from "./frame/use-job-link.ts";
import { useOutsideJob } from "./frame/use-outside-job.ts";
import { usePerson } from "./frame/use-person.ts";
import { useSidebarSearch } from "./frame/use-sidebar-search.ts";
import { useWorkingOn } from "./frame/use-working-on.ts";
import { type WaitingJob, waitingNow } from "./frame/waiting-now.ts";
import { DigitsContext } from "./i18n.ts";
import { useOtherComputer } from "./other/other-now.ts";
import { isOther } from "./other/other-route.ts";
import { OtherScreen } from "./other/OtherScreen.tsx";
import { Preview } from "./preview/Preview.tsx";
import { ProfileScreen } from "./profile/ProfileScreen.tsx";
import { ReportContext, useReporting } from "./report/report-context.ts";
import { ReportDialog } from "./report/ReportDialog.tsx";
import { AboutSettings } from "./settings/AboutSettings.tsx";
import { AdvancedSettings } from "./settings/AdvancedSettings.tsx";
import { LiveSites } from "./settings/BrowserSettings.tsx";
import { LiveOrganization } from "./settings/ManagedPolicy.tsx";
import { DataSettings } from "./settings/DataSettings.tsx";
import { lookHash } from "./find/find-route.ts";
import { FindHereProvider } from "./find/FindHere.tsx";
import { FindScreen } from "./find/FindScreen.tsx";
import { ListScreen } from "./find/ListScreen.tsx";
import { FallbackAgent } from "./settings/FallbackAgent.tsx";
import { LiveOutsideAgents } from "./settings/outside/LiveOutsideAgents.tsx";
import { LivePhones } from "./settings/phones/LivePhones.tsx";
import { OtherComputerPart } from "./settings/phones/OtherComputerPart.tsx";
import { UsagePage } from "./settings/usage/UsagePage.tsx";
import { HeardLimits } from "./settings/providers/LimitRow.tsx";
import { LiveProviders } from "./settings/providers/LiveProviders.tsx";
import { providerInRoute } from "./settings/providers/provider-route.ts";
import { isSettings, sectionInRoute } from "./settings/sections.ts";
import { type Part, useParts } from "./settings/parts.ts";
import { SettingsContent } from "./settings/SettingsContent.tsx";
import { SettingsWindow } from "./settings/SettingsWindow.tsx";
import { SetupScreen } from "./setup/SetupScreen.tsx";
import { isSetup } from "./setup/steps.ts";
import { useSetupLeft } from "./setup/use-setup-left.ts";
import { OpenedAgain } from "./turn/opened-again.ts";
import { TurnScreen } from "./turn/TurnScreen.tsx";
import { placeOf, turnInRoute, turnRoute } from "./turn/turn-route.ts";
import { type SettingsState, useSettings } from "./use-settings.ts";
import { LiveWorkspace } from "./workspace/LiveWorkspace.tsx";
import { NewWorkspace } from "./workspace/NewWorkspace.tsx";
import { forgetDroppedBut } from "./workspace/dropped-pictures.ts";

interface RootProps {
  readonly initial: Settings;
  readonly setAside: string | undefined;
}

const PREVIEW = "#preview/";
const NO_ENTRIES: readonly MenuModels[] = [];

/** The address after the #, such as "settings" or "preview/workspace". */
function currentRoute(): string {
  return location.hash.slice(1);
}

/** The address of `route` as `location.hash` reads it, which is "" for the first page. */
const hashOf = (route: string): string => (route === "" ? "" : `#${route}`);

/** The application a Workspace address opens, such as "12" in "workspace/12". */
const openedIn = (route: string): string | undefined => /^workspace\/(\d{1,9})$/.exec(route)?.[1];

/** The pages the small view of the agent's tab may lie over. One beside a page has a tab of its own. */
const FLOATS_OVER =
  /^((applications(?!\/turn\/addresses\/\d)|cv(?!\/build)|answers|profile)(\/|$)|find$)/;

interface PageProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly setAside: string | undefined;
}

interface LiveSettingsProps extends Omit<PageProps, "state"> {
  readonly stateOf: (part: Part) => SettingsState;
  /** The page that opened Settings, which Close goes back to. */
  readonly back: string;
}

function LiveAbout() {
  const { update } = useFrameData();
  return update === undefined ? null : <AboutSettings update={update} actions={window.applycalm} />;
}

/** The phones and computers that may connect, and the other computer that this one connects to. */
function Devices({ visible }: { readonly visible: boolean }) {
  return (
    <>
      <LivePhones visible={visible} />
      <OtherComputerPart visible={visible} />
    </>
  );
}

/** Settings over the page that opened it. */
function LiveSettings({ route, stateOf, setAside, back }: LiveSettingsProps) {
  const { id, rest } = providerInRoute(route);
  const section = sectionInRoute(route);
  const providers = stateOf("providers");
  return (
    <SettingsWindow
      route={route}
      section={section}
      setAside={setAside}
      onClose={() => {
        location.hash = back;
      }}
    >
      <SettingsContent
        section={section}
        stateOf={stateOf}
        providers={
          <MenuModelsContext value={{ ...use(MenuModelsContext), change: menuChange(providers) }}>
            <HeardLimits>
              <LiveProviders
                visible={section === "providers"}
                state={providers}
                selected={id}
                selectedAccount={rest[0]}
              />
            </HeardLimits>
            <FallbackAgent visible={section === "providers"} state={providers} />
          </MenuModelsContext>
        }
        usage={
          <UsagePage
            visible={section === "usage"}
            settings={providers.settings}
            actions={window.applycalm}
          />
        }
        sites={
          <>
            <LiveOrganization />
            <LiveSites />
          </>
        }
        phones={<Devices visible={section === "phones"} />}
        outside={<LiveOutsideAgents />}
        data={<DataSettings actions={window.applycalm} state={stateOf("data")} />}
        advanced={
          <AdvancedSettings
            stateOf={stateOf}
            visible={section === "advanced"}
            testCollector={window.applycalm.testCollector}
          />
        }
        about={<LiveAbout />}
      />
    </SettingsWindow>
  );
}

/** The app's own pages. It opens on a new application (DESIGN.md). */
function AppPage({ route, state }: Omit<PageProps, "setAside">) {
  if (route === "cv/import" || route.startsWith("cv/import/"))
    return <ImportScreen route={route} state={state} />;
  if (isBuild(route)) return <BuildScreen route={route} state={state} />;
  if (route === "find") return <FindScreen route={route} state={state} />;
  if (route.startsWith("find/")) return <ListScreen key={route} route={route} state={state} />;
  if (route === EMPLOYERS_ROUTE) return <EmployersScreen route={route} state={state} />;
  const turn = turnInRoute(route);
  if (turn !== undefined) return <TurnScreen route={route} place={turn} state={state} />;
  if (route === "applications" || route.startsWith("applications/"))
    return <ApplicationsScreen route={route} state={state} />;
  const [page, id, part] = route.split("/");
  if (page === "cv" && id !== undefined && part === "edit")
    return <CvFormScreen key={route} route={route} id={id} state={state} />;
  if (route === "cv" || route.startsWith("cv/")) return <CvsScreen route={route} state={state} />;
  if (route === "answers" || route.startsWith("answers/"))
    return <AnswersScreen key={route} route={route} state={state} />;
  if (route === "profile" || route.startsWith("profile/"))
    return <ProfileScreen key={route} route={route} state={state} />;
  if (isOther(route)) return <OtherScreen route={route} state={state} />;
  if (isSetup(route)) return <SetupScreen route={route} state={state} />;
  const opened = openedIn(route);
  if (opened !== undefined)
    return <LiveWorkspace key={opened} route={route} id={opened} state={state} />;
  return <NewWorkspace route="workspace" state={state} live search={searchOfNew(route)} />;
}

/**
 * Opens the application whose notification the person pressed, over whatever page shows, or its
 * place on Your turn while others wait too. One about several opens Your turn. Gives how often that
 * was the page's own address already.
 */
function useOpenedFromOutside(waiting: readonly WaitingJob[] | undefined, page: string): number {
  const now = useRef({ waiting, page });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    now.current = { waiting, page };
  }, [waiting, page]);
  useEffect(
    () =>
      window.applycalm.onOpenApplication((application) => {
        const { waiting: waits = [], page: shows } = now.current;
        const to = application === null ? turnRoute() : placeOf(waits, application);
        if (to === shows) setAgain((times) => times + 1);
        location.hash = `#${to}`;
      }),
    [],
  );
  useEffect(
    () =>
      window.applycalm.onShowLook((search) => {
        location.hash = lookHash(search);
      }),
    [],
  );
  // A reminder is kept on the application's record, and several are marked in the list.
  useEffect(
    () =>
      window.applycalm.onOpenFollowUps((application) => {
        location.hash = application === null ? "#applications" : `#applications/${application}`;
      }),
    [],
  );
  return again;
}

interface LiveFrameProps {
  readonly page: string;
  /** Settings is open over the page. */
  readonly covered: boolean;
  readonly children: ReactNode;
}

/**
 * The frame's data from the person's own files, their name, the applications at work and the
 * sidebar's search, the errors nothing caught in the main process, and a job's link that waits.
 */
function LiveFrame({ page, covered, children }: LiveFrameProps) {
  const person = usePerson();
  const workingOn = useWorkingOn();
  const { threads } = workingOn;
  const again = useOpenedFromOutside(threads && waitingNow(workingOn), page);
  const errors = useErrors();
  const keptWorkspace = useKeptWorkspace();
  const search = useSidebarSearch();
  const jobLink = useJobLink(page, covered);
  const outside = useOutsideJob();
  const cvImport = useImportStatus();
  const update = useAppUpdate();
  const other = useOtherComputer();
  const [failures, setFailures] = useState<readonly JobFailure[]>([]);
  const [failedSearch, setFailedSearch] = useState<string>();
  const notSaved = {
    jobFailures: { failures, set: setFailures },
    searchFailure: { name: failedSearch, setName: setFailedSearch },
  };
  const waits = { errors, keptWorkspace, jobLink, outside, cvImport, update, other };
  return (
    <FrameDataContext value={{ ...FIRST_RUN, person, ...workingOn, search, ...waits, ...notSaved }}>
      <OpenedAgain value={again}>{children}</OpenedAgain>
      <FloatingTab open={openedIn(page)} shows={FLOATS_OVER.test(page)} />
      <UndoVoice />
    </FrameDataContext>
  );
}

/**
 * The page Settings opened over, which stays drawn behind it, and the address that page reads and
 * moves: under Settings a save that ends moves the page behind, which Close then goes back to.
 */
function useBehind() {
  const [behind, setBehind] = useState(() => (isSettings(currentRoute()) ? "" : currentRoute()));
  const kept = useRef(behind);
  const [keep] = useState(() => (next: string) => {
    kept.current = next;
    setBehind(next);
  });
  const [address] = useState<PageAddress>(() => ({
    current: () => (isSettings(currentRoute()) ? hashOf(kept.current) : location.hash),
    go: (next) => {
      if (isSettings(currentRoute())) keep(next.replace(/^#/, ""));
      else location.hash = next;
    },
  }));
  return { behind, keep, address };
}

/** What the person chose in Settings, for every part of the page that follows it. */
function Chosen({ state, children }: { state: SettingsState; readonly children: ReactNode }) {
  const { settings } = state;
  const choices = useMemo(() => choicesOf(settings), [settings]);
  const menu = {
    entries: settings.menuModels ?? NO_ENTRIES,
    defaults: useMemo(() => defaultModels(settings), [settings]),
    ...useMemo(() => typedModels(settings), [settings]),
    change: menuChange(state),
  };
  return (
    <DirectionProvider direction={directionOf(settings.language)}>
      <DigitsContext value={settings.digits ?? "latn"}>
        <ChoicesContext value={choices}>
          <MenuModelsContext value={menu}>{children}</MenuModelsContext>
        </ChoicesContext>
      </DigitsContext>
    </DirectionProvider>
  );
}

/**
 * The app's page for the address, or a preview page of the design when the address starts with
 * #preview/ (DESIGN.md step 4).
 */
export function Root({ initial, setAside }: RootProps) {
  // What failed stays known while Settings is closed. The person menu saves what General shows.
  const stateOf = useParts(useSettings(initial));
  const state = stateOf("general");
  const [route, setRoute] = useState(currentRoute);
  const { behind, keep, address } = useBehind();
  const [find] = useState(findRequests);
  const cover = useCommandCover();
  const reporting = useReporting();
  useEffect(() => {
    const follow = () => {
      const next = currentRoute();
      find.moved();
      setRoute(next);
      if (!isSettings(next)) keep(next);
    };
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, [keep, find]);
  const settings = isSettings(route);
  const page = settings ? behind : route;
  // Files dropped on a row wait for the page they open, and go once the page shows another.
  useEffect(() => forgetDroppedBut(openedIn(page)), [page]);
  useSetupLeft(page, state);
  const preview = `#${route}`.startsWith(PREVIEW);
  return (
    <Chosen state={state}>
      <FindRequest value={find}>
        <ReportContext value={reporting}>
          {preview ? (
            <Preview route={route.slice(PREVIEW.length - 1)} state={state} />
          ) : (
            <LiveFrame page={page} covered={settings}>
              <CommandDismissed value={cover.dismissed}>
                <CoveredContext value={settings || cover.held}>
                  <PageAddressContext value={address}>
                    <FindHereProvider agent={state.settings}>
                      <AppPage route={page} state={state} />
                    </FindHereProvider>
                  </PageAddressContext>
                </CoveredContext>
              </CommandDismissed>
              {settings ? (
                <LiveSettings
                  route={route}
                  stateOf={stateOf}
                  setAside={setAside}
                  back={`#${behind}`}
                />
              ) : (
                <ReportDialog />
              )}
            </LiveFrame>
          )}
        </ReportContext>
      </FindRequest>
    </Chosen>
  );
}
