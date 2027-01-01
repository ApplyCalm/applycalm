// The other computer as the page's screens follow it: what it shows of the connection, one of its
// applications, and all of them.
import type { Clock } from "@applycalm/core/phone-side/clock";
import { ApplicationList, type ListShown } from "@applycalm/core/phone-side/application-list";
import { JobDesk } from "@applycalm/core/phone-side/desk";
import type { Ask, JobShown, OpenJob } from "@applycalm/core/phone-side/open-job";
import { useEffect, useSyncExternalStore } from "react";
import type { OtherComputer } from "../../shared/other-computer.ts";
import { usePageShown } from "../page-shown.ts";
import { BridgeLink } from "./bridge-link.ts";

const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};

function made() {
  const link = new BridgeLink(window.applycalm);
  return { link, desk: new JobDesk(link), list: new ApplicationList(link, clock) };
}
let kept: ReturnType<typeof made> | undefined;
/** Made with the first screen that asks, and then there for as long as the page is. */
const other = () => (kept ??= made());

const listenLink = (changed: () => void) => other().link.listen(changed);
const viewLink = () => other().link.view();
export const useOtherComputer = (): OtherComputer => useSyncExternalStore(listenLink, viewLink);

/** Asks that computer for one thing, for what no application here holds. */
export const askOther: Ask = (name, input) => other().link.ask(name, input);

/** An application there as it was last read, and what the person can do with it. */
export type JobNow = JobShown & { readonly open: OpenJob };
export function useOtherJob(application: string): JobNow {
  const open = other().desk.job(application);
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

const listenList = (changed: () => void) => other().list.listen(changed);
const shownList = () => other().list.shown();
/** Every application there, read again for as long as the person can see the page. */
export function useOtherList(): ListShown & { readonly again: () => void } {
  const shown = usePageShown();
  useEffect(() => {
    other().list.watched(shown);
    return () => other().list.watched(false);
  }, [shown]);
  return { ...useSyncExternalStore(listenList, shownList), again: other().list.again };
}
