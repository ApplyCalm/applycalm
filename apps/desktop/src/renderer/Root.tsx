import { DirectionProvider } from "@base-ui/react/direction-provider";
import { type ReactNode, useEffect, useState } from "react";
import { directionOf, type Settings } from "../shared/settings.ts";
import { AnswersScreen } from "./answers/AnswersScreen.tsx";
import { ApplicationsScreen } from "./applications/ApplicationsScreen.tsx";
import { ImportScreen } from "./cv-import/ImportScreen.tsx";
import { CvsScreen } from "./cvs/CvsScreen.tsx";
import { FIRST_RUN, FrameDataContext } from "./frame/frame-data.ts";
import { useErrors } from "./frame/use-errors.ts";
import { usePerson } from "./frame/use-person.ts";
import { useWorkingOn } from "./frame/use-working-on.ts";
import { Preview } from "./preview/Preview.tsx";
import { ProfileScreen } from "./profile/ProfileScreen.tsx";
import { SettingsPage } from "./settings/SettingsPage.tsx";
import { LiveProviders } from "./settings/providers/LiveProviders.tsx";
import { providerInRoute } from "./settings/providers/provider-route.ts";
import { type SettingsState, useSettings } from "./use-settings.ts";
import { LiveWorkspace } from "./workspace/LiveWorkspace.tsx";
import { NewWorkspace } from "./workspace/NewWorkspace.tsx";
import { forgetDroppedBut } from "./workspace/dropped-pictures.ts";

interface RootProps {
  readonly initial: Settings;
  readonly setAside: string | undefined;
}

const PREVIEW = "#preview/";
/** The address after the #, such as "settings" or "preview/workspace". */
function currentRoute(): string {
  return location.hash.slice(1);
}

/** The application a Workspace address opens, such as "12" in "workspace/12". */
const openedIn = (route: string): string | undefined => /^workspace\/(\d{1,9})$/.exec(route)?.[1];

interface PageProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly setAside: string | undefined;
}

/** The app's own pages. It opens on a new application (DESIGN.md). */
function AppPage({ route, state, setAside }: PageProps) {
  if (route === "settings" || route.startsWith("settings/")) {
    const { id, rest } = providerInRoute(route);
    const account = id === "codex" ? rest[0] : undefined;
    const providers = <LiveProviders state={state} selected={id} selectedAccount={account} />;
    return (
      <SettingsPage route={route} state={state} setAside={setAside} providers={providers} live />
    );
  }
  if (route === "cv/import") return <ImportScreen route={route} state={state} />;
  if (route === "applications" || route.startsWith("applications/"))
    return <ApplicationsScreen route={route} state={state} />;
  if (route === "cv" || route.startsWith("cv/")) return <CvsScreen route={route} state={state} />;
  if (route === "answers" || route.startsWith("answers/"))
    return <AnswersScreen key={route} route={route} state={state} />;
  if (route === "profile" || route.startsWith("profile/"))
    return <ProfileScreen key={route} route={route} state={state} />;
  const opened = openedIn(route);
  if (opened !== undefined)
    return <LiveWorkspace key={opened} route={route} id={opened} state={state} />;
  return <NewWorkspace route="workspace" state={state} live />;
}

/**
 * The frame's data from the person's own files, their name and the applications at work, and the
 * errors nothing caught in the main process.
 */
function LiveFrame({ children }: { readonly children: ReactNode }) {
  const person = usePerson();
  const workingOn = useWorkingOn();
  const errors = useErrors();
  return (
    <FrameDataContext value={{ ...FIRST_RUN, person, ...workingOn, errors }}>
      {children}
    </FrameDataContext>
  );
}

/**
 * The app's page for the address, or a preview page of the design when the address starts with
 * #preview/ (DESIGN.md step 4).
 */
export function Root({ initial, setAside }: RootProps) {
  const state = useSettings(initial);
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const follow = () => setRoute(currentRoute());
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);
  // Files dropped on a row wait for the page they open, and go once the page shows another.
  useEffect(() => forgetDroppedBut(openedIn(route)), [route]);
  const preview = `#${route}`.startsWith(PREVIEW);
  return (
    <DirectionProvider direction={directionOf(state.settings.language)}>
      {preview ? (
        <Preview route={route.slice(PREVIEW.length - 1)} state={state} />
      ) : (
        <LiveFrame>
          <AppPage route={route} state={state} setAside={setAside} />
        </LiveFrame>
      )}
    </DirectionProvider>
  );
}
