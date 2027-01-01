// The other computer as the page's screens follow it: what it shows of the connection, one of its
// applications, and all of them.
import type { Clock } from "@applycalm/core/phone-side/clock";
import { ApplicationList, type ListShown } from "@applycalm/core/phone-side/application-list";
import { type AskedSite, openAskedSite } from "@applycalm/core/phone-side/asked-site";
import { JobDesk } from "@applycalm/core/phone-side/desk";
import { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { type JobTabs, LiveTabs } from "@applycalm/core/phone-side/live/tabs";
import type { Ask, JobShown, OpenJob } from "@applycalm/core/phone-side/open-job";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { OtherComputer } from "../../shared/other-computer.ts";
import { usePageShown } from "../page-shown.ts";
import { BridgeLink } from "./bridge-link.ts";
import { useHeld } from "./held.ts";

const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};

function made() {
  const link = new BridgeLink(window.applycalm);
  const tabs = new LiveTabs(link, clock);
  const cut = new Set<number>();
  // The next computer's tabs can have the same numbers.
  link.listen(() => link.view().state === "paired" || cut.clear());
  return {
    link,
    tabs,
    desk: new JobDesk(link),
    list: new ApplicationList(link, clock),
    page: (application: string) =>
      new LivePage(application, { link, tabs, clock, now: clock.steady, cut, atComputer: true }),
  };
}
let kept: ReturnType<typeof made> | undefined;
/** Made with the first screen that asks, and then there for as long as the page is. */
const other = () => (kept ??= made());

const listenLink = (changed: () => void) => other().link.listen(changed);
const viewLink = () => other().link.view();
export const useOtherComputer = (): OtherComputer => useSyncExternalStore(listenLink, viewLink);

/** Asks that computer for one thing, for what no application here holds. */
export const askOther: Ask = (name, input) => other().link.ask(name, input);

/** Opens the page a site's card asks about in that computer's browser, and says whether it did. */
export const openSite = async (card: AskedSite): Promise<boolean> =>
  (await openAskedSite(other().link, card)) === "opened";

/** An application there as it was last read, and what the person can do with it. */
export type JobNow = JobShown & { readonly open: OpenJob };
export function useOtherJob(application: string): JobNow {
  const open = other().desk.job(application);
  return { ...useSyncExternalStore(open.listen, open.shown), open };
}

const listenTabs = (changed: () => void) => other().tabs.listen(changed);
const saidTabs = () => other().tabs.said();
/** The tabs an application has open there, or undefined until this connection named them. */
export function useOtherTabs(application: string): JobTabs | undefined {
  useSyncExternalStore(listenTabs, saidTabs);
  return other().tabs.of(application);
}

/** How long a page goes on that the person cannot see, as they may copy from another app. */
const AWAY_MS = 60_000;

/** One application's page there, live for as long as its screen is before the person, and not
 * `covered`, as by Settings. */
export function useOtherPage(
  application: string,
  covered: boolean,
): {
  readonly page: LivePage;
  readonly shown: PageShown;
} {
  const [page] = useState(() => other().page(application));
  const shows = usePageShown();
  const away = useHeld(!shows || covered, AWAY_MS);
  useEffect(() => {
    page.watched(!away);
    return () => page.watched(false);
  }, [page, away]);
  return { page, shown: useSyncExternalStore(page.listen, page.shown) };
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
