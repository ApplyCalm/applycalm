import { DirectionProvider } from "@base-ui/react/direction-provider";
import { useEffect, useState } from "react";
import { directionOf, type Settings } from "../shared/settings.ts";
import { App } from "./App.tsx";
import { Preview } from "./preview/Preview.tsx";
import { useSettings } from "./use-settings.ts";

interface RootProps {
  readonly initial: Settings;
  readonly setAside: string | undefined;
}

const PREVIEW = "#preview/";

/** The address after #preview/, or undefined when the page is not a preview. */
function previewRoute(): string | undefined {
  return location.hash.startsWith(PREVIEW) ? location.hash.slice(PREVIEW.length) : undefined;
}

/**
 * The settings page, or a preview page of the design when the address ends in #preview/<route>
 * (DESIGN.md step 4). Step 7 deletes the preview pages.
 */
export function Root({ initial, setAside }: RootProps) {
  const state = useSettings(initial);
  const [route, setRoute] = useState(previewRoute);
  useEffect(() => {
    const follow = () => setRoute(previewRoute());
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);
  return (
    <DirectionProvider direction={directionOf(state.settings.language)}>
      {route === undefined ? (
        <App state={state} setAside={setAside} />
      ) : (
        <Preview route={route} state={state} />
      )}
    </DirectionProvider>
  );
}
