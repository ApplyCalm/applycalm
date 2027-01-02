// How a screen follows the connection and the person's choices.
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import type { LooksShown } from "./finds/look-list.ts";
import type { LookShown, OpenLook } from "./finds/open-look.ts";
import { CvPages, type SentCv } from "@applycalm/core/phone-side/cv-pages";
import { approval, sendsSame } from "@applycalm/core/phone-side/cv-review";
import { writtenFromRight } from "./languages.ts";
import type { LinkView } from "@applycalm/core/phone-side/phone-link";
import type { JobShown, OpenJob } from "@applycalm/core/phone-side/open-job";
import type { ListShown } from "@applycalm/core/phone-side/application-list";
import type { CvsShown } from "./jobs/cv-list.ts";
import type { NewCv, NewCvShown } from "./jobs/new-cv.ts";
import type { CvShown, OpenCv } from "./jobs/open-cv.ts";
import type { FormOf } from "./profile/forms.ts";
import type { ProfileShown } from "./profile/my-profile.ts";
import type { FormShown, OpenForm } from "./profile/open-form.ts";
import type { JobTabs } from "@applycalm/core/phone-side/live/tabs";
import {
  applicationList,
  beforeLeaving,
  cvCovers,
  cvDesk,
  cvList,
  desk,
  linePresses,
  link,
  livePage,
  liveTabs,
  lookDesk,
  lookList,
  myProfile,
  newCv,
  newNeeds,
  profileDesk,
  settings,
} from "./phone.ts";
import type { SettingsView } from "./settings/app-settings.ts";
import { untilTomorrow } from "./when.ts";

export const useLink = (): LinkView => useSyncExternalStore(link.listen, link.view);
export const useSettings = (): SettingsView => useSyncExternalStore(settings.listen, settings.view);

export const useLinePresses = () => useSyncExternalStore(linePresses.listen, linePresses.shown);

/** What began to wait for the person and is not on their screen. */
export const useNewNeeds = () => ({
  shown: useSyncExternalStore(newNeeds.listen, newNeeds.shown),
  left: useSyncExternalStore(newNeeds.listen, newNeeds.left),
});

/** An application as the phone last read it, and what the person can do with it. */
export type JobNow = JobShown & { readonly open: OpenJob };
export function useJob(application: string): JobNow {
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

/** Whether the person has the screen before them. `leaves` hears at once that the app does not. */
function useBefore(leaves: () => void): boolean {
  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "background") leaves();
      setFront(state !== "background");
    });
    return () => watching.remove();
  }, [leaves]);
  return front && focused;
}

/** A time of today, which is another one once the day is over, also while the app was away. */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const look = () => setNow(new Date());
    const over = setTimeout(look, untilTomorrow(now));
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => {
      clearTimeout(over);
      watching.remove();
    };
  }, [now]);
  return now;
}

/** The tabs an application has open on the computer, as far as this connection named them. */
export function useJobTabs(application: string): JobTabs | undefined {
  useSyncExternalStore(liveTabs.listen, liveTabs.said);
  return liveTabs.of(application);
}

const leavesList = () => applicationList.watched(false);
/** Every application on the computer, kept new for as long as the screen is before the person. */
export function useApplications(): ListShown {
  const watched = useBefore(leavesList);
  useEffect(() => {
    applicationList.watched(watched);
    return leavesList;
  }, [watched]);
  return useSyncExternalStore(applicationList.listen, applicationList.shown);
}

const leavesCvs = () => cvList.watched(false);
/** Every CV of the person's, read as they come to the screen. */
export function useCvs(): CvsShown {
  const watched = useBefore(leavesCvs);
  useEffect(() => {
    cvList.watched(watched);
    return leavesCvs;
  }, [watched]);
  return useSyncExternalStore(cvList.listen, cvList.shown);
}

/** Whether the phone can ask the computer for something the person looks at. */
function useAsks(watched: boolean): boolean {
  const view = useLink();
  return watched && view.state === "paired" && view.connection === "open";
}

/** The first page of each of `cvs`, held only while the screen is before the person. */
export function useCovers(cvs: readonly SentCv[]) {
  const watched = useBefore(cvCovers.forget);
  const ready = useAsks(watched);
  useEffect(() => (watched ? cvCovers.forget : undefined), [watched]);
  useEffect(() => {
    if (ready) cvCovers.want(cvs);
  }, [ready, cvs]);
  return useSyncExternalStore(cvCovers.listen, cvCovers.shown);
}

/** One CV as the phone last read it, with the form the person has open on it. */
export type CvNow = CvShown & { readonly open: OpenCv };
export function useCv(id: string): CvNow {
  const open = cvDesk.cv(id);
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

/** The new CV that the computer makes from a file of this phone, as it was read last. */
export type NewCvNow = NewCvShown & { readonly open: NewCv };
export const useNewCv = (): NewCvNow => ({
  ...useSyncExternalStore(newCv.listen, newCv.shown),
  open: newCv,
});

/** The file that goes from the phone to a CV now, whichever that is. */
export const useFileOnItsWay = () => useSyncExternalStore(cvDesk.way.listen, cvDesk.way.file);

const leavesLooks = () => lookList.watched(false);
/** Every search for jobs, kept new for as long as the screen is before the person. */
export function useLooks(): LooksShown {
  const watched = useBefore(leavesLooks);
  useEffect(() => {
    lookList.watched(watched);
    return leavesLooks;
  }, [watched]);
  return useSyncExternalStore(lookList.listen, lookList.shown);
}

/** One search as the phone last read it. Its `list` counts as seen while it is before the person. */
export type LookNow = LookShown & { readonly open: OpenLook };
export function useLook(search: string, list: boolean): LookNow {
  const open = lookDesk.look(search);
  const leaves = useCallback(() => {
    if (list) open.inView(false);
  }, [open, list]);
  const watched = useBefore(leaves);
  const shown = useSyncExternalStore(open.listen, open.shown);
  useEffect(() => {
    if (list) open.inView(watched);
    return leaves;
  }, [open, list, watched, leaves]);
  return { ...shown, open };
}

const leavesProfile = () => myProfile.watched(false);
/** The person's profile, read as they come to the screen. */
export function useProfile(): ProfileShown {
  const watched = useBefore(leavesProfile);
  useEffect(() => {
    myProfile.watched(watched);
    return leavesProfile;
  }, [watched]);
  return useSyncExternalStore(myProfile.listen, myProfile.shown);
}

/** A form of My profile as the person has it open. */
export type FormNow = FormShown & { readonly open: OpenForm };
export function useProfileForm(of: FormOf): FormNow {
  const [open] = useState(() => profileDesk.form(of));
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

/** How often the times in a list run on. */
const STEP_MS = 15_000;
const everyStep = (changed: () => void) => {
  const timer = setInterval(changed, STEP_MS);
  const stop = link.listen(changed);
  return () => {
    clearInterval(timer);
    stop();
  };
};
const step = (now: number) => now - (now % STEP_MS);
const stepNow = () => {
  const now = link.computerNow();
  return now === undefined ? undefined : step(now);
};
const stepHere = () => stepNow() ?? step(Date.now());
/** The computer's time, in steps. Undefined where it named none, or `unsure` whether it is right. */
export function useComputerNow(unsure: boolean): number | undefined {
  const now = useSyncExternalStore(everyStep, stepNow);
  return unsure ? undefined : now;
}

/** The time that says which day today is, by the phone's own clock where the computer named none. */
export const useDayNow = (): number => useSyncExternalStore(everyStep, stepHere);

/** Tells whether the part that asks is still there, once what it waited for came. */
export function useIsHere(): () => boolean {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return () => here.current;
}

/** Whether the computer could not be asked for a while. */
export function useOffline(): boolean {
  const view = useLink();
  return useHeld(view.state !== "paired" || view.connection !== "open", QUIET_MS);
}

/** One application's page, live for as long as its screen is before the person. */
export function useLivePage(application: string) {
  const [page] = useState(() => livePage(application));
  const leaves = useCallback(() => page.watched(false), [page]);
  const watched = useBefore(leaves);
  useEffect(() => {
    page.watched(watched);
    if (watched) beforeLeaving.add(page.settles);
    return () => {
      beforeLeaving.delete(page.settles);
      leaves();
    };
  }, [page, watched, leaves]);
  return { page, shown: useSyncExternalStore(page.listen, page.shown) };
}

/** What came of `pages`, and whether the phone can ask for more. It forgets them as the app or their
 * screen leaves the front, and as that screen closes. */
export function usePages(pages: CvPages) {
  const leaves = useCallback(() => pages.watched(false), [pages]);
  const watched = useBefore(leaves);
  useEffect(() => () => pages.forget(), [pages]);
  useEffect(() => pages.watched(watched), [pages, watched]);
  const ready = useAsks(watched);
  useEffect(() => {
    if (ready) pages.resume();
  }, [pages, ready]);
  return { shown: useSyncExternalStore(pages.listen, pages.shown), ready };
}

/** A connection that is back sooner than this is never said to be lost, as in T3 Code. */
export const QUIET_MS = 800;

/** Whether `now` has held for `ms`, so something that is over at once is never shown. It starts anew
 * for another thing it is `about`. */
export function useHeld(now: boolean, ms: number, about?: number): boolean {
  const [held, setHeld] = useState<{ readonly about: number | undefined }>();
  useEffect(() => {
    if (!now) return undefined;
    const timer = setTimeout(() => setHeld({ about }), ms);
    return () => {
      clearTimeout(timer);
      setHeld(undefined);
    };
  }, [now, ms, about]);
  return now && held !== undefined && held.about === about;
}

/** Whether it was pressed within `ms`, and what a press calls. */
export function usePressed(ms: number): readonly [boolean, () => void] {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return undefined;
    const timer = setTimeout(() => setPressed(false), ms);
    return () => clearTimeout(timer);
  }, [pressed, ms]);
  return [pressed, useCallback(() => setPressed(true), [])];
}
