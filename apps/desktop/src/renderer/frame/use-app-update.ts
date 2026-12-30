// The app's own update as it stands, for the sidebar and Settings' About (ARCHITECTURE §9).
import { useEffect, useState } from "react";
import type { AppUpdate } from "../../shared/app-update.ts";
import { latestReads } from "../latest.ts";

/** Where About stands, which the sidebar's line and the app's menu lead to. */
export const ABOUT = "settings/about";

/** Read again each time the app tells of a step. Its menu's item opens About. */
export function useAppUpdate(): AppUpdate | undefined {
  const [update, setUpdate] = useState<AppUpdate>();
  useEffect(() => {
    const reads = latestReads(setUpdate);
    const reload = () => void reads.read(() => window.applycalm.getAppUpdate());
    reload();
    const stop = window.applycalm.onAppUpdateChanged(reload);
    return () => {
      reads.stop();
      stop();
    };
  }, []);
  useEffect(
    () =>
      window.applycalm.onShowAppUpdate(() => {
        location.hash = `#${ABOUT}`;
      }),
    [],
  );
  return update;
}
