import { DirectionProvider } from "@base-ui/react/direction-provider";
import { useEffect, useState } from "react";
import { directionOf, type Settings } from "../shared/settings.ts";
import { type Destination } from "./frame/AppFrame.tsx";
import { FIRST_RUN, FrameDataContext } from "./frame/frame-data.ts";
import { NotBuilt } from "./frame/NotBuilt.tsx";
import { Preview } from "./preview/Preview.tsx";
import { SettingsPage } from "./settings/SettingsPage.tsx";
import { type SettingsState, useSettings } from "./use-settings.ts";
import { NewWorkspace } from "./workspace/NewWorkspace.tsx";

interface RootProps {
  readonly initial: Settings;
  readonly setAside: string | undefined;
}

const PREVIEW = "#preview/";
const NOT_BUILT: ReadonlySet<string> = new Set(["applications", "profile", "cv", "answers"]);

function isNotBuilt(route: string): route is Destination {
  return NOT_BUILT.has(route);
}

/** The address after the #, such as "settings" or "preview/workspace". */
function currentRoute(): string {
  return location.hash.slice(1);
}

interface PageProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly setAside: string | undefined;
}

/** The app's own pages. Until it keeps applications, it opens on a new one (DESIGN.md). */
function AppPage({ route, state, setAside }: PageProps) {
  if (route === "settings") return <SettingsPage route={route} state={state} setAside={setAside} />;
  if (isNotBuilt(route)) return <NotBuilt route={route} current={route} state={state} />;
  return <NewWorkspace route="workspace" state={state} live />;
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
  const preview = `#${route}`.startsWith(PREVIEW);
  return (
    <DirectionProvider direction={directionOf(state.settings.language)}>
      {preview ? (
        <Preview route={route.slice(PREVIEW.length - 1)} state={state} />
      ) : (
        <FrameDataContext value={FIRST_RUN}>
          <AppPage route={route} state={state} setAside={setAside} />
        </FrameDataContext>
      )}
    </DirectionProvider>
  );
}
