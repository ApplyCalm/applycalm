// How a screen follows the connection and the person's choices.
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { CvPages } from "./jobs/cv-pages.ts";
import { approval, sendsSame } from "./jobs/cv-review.ts";
import { writtenFromRight } from "./languages.ts";
import type { LinkView } from "./link/phone-link.ts";
import type { JobShown, OpenJob } from "./jobs/open-job.ts";
import { desk, link, settings } from "./phone.ts";
import type { SettingsView } from "./settings/app-settings.ts";

export const useLink = (): LinkView => useSyncExternalStore(link.listen, link.view);
export const useSettings = (): SettingsView => useSyncExternalStore(settings.listen, settings.view);

/** An application as the phone last read it, and what the person can do with it. */
export function useJob(application: string): JobShown & { readonly open: OpenJob } {
  const open = desk.job(application);
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

/** The pages of the PDF that Approve CV would send as its card stood when they were opened, or
 * undefined once the CV changed or waits no more. */
export function useSentPdf(application: string) {
  const { job, review } = useJob(application);
  const changes = job?.cvChanges;
  const [opened] = useState(() => {
    if (!changes) return undefined;
    const { input } = approval(application, changes, review);
    const fromRight = writtenFromRight(changes.language);
    return { ...input, fromRight, pages: new CvPages(link.ask, input) };
  });
  if (!changes || opened === undefined) return undefined;
  return sendsSame(opened, approval(application, changes, review).input) ? opened : undefined;
}

/** What came of `pages`, and whether the phone can ask for more. It forgets them as the app or their
 * screen leaves the front, and as that screen closes. */
export function usePages(pages: CvPages) {
  const view = useLink();
  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "background") pages.watched(false);
      setFront(state !== "background");
    });
    return () => {
      watching.remove();
      pages.forget();
    };
  }, [pages]);
  const watched = front && focused;
  useEffect(() => pages.watched(watched), [pages, watched]);
  const ready = watched && view.state === "paired" && view.connection === "open";
  useEffect(() => {
    if (ready) pages.resume();
  }, [pages, ready]);
  return { shown: useSyncExternalStore(pages.listen, pages.shown), ready };
}

/** A connection that is back sooner than this is never said to be lost, as in T3 Code. */
export const QUIET_MS = 800;

/** Whether `now` has held for `ms`, so something that is over at once is never shown. */
export function useHeld(now: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(() => setHeld(true), ms);
    return () => {
      clearTimeout(timer);
      setHeld(false);
    };
  }, [now, ms]);
  return now && held;
}
