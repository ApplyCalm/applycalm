// What tab-host.ts runs for tab-profiles.e2e.ts: the tabs of the browser's first profile beside
// those of another, in windows that never show. Each session notes every call that sets it up.
import { once } from "node:events";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { partitionOf } from "@applycalm/browser-engine/browser-profiles";
import { FIRST_PROFILE } from "@applycalm/browser-engine/profile-id";
import { type BrowserTab, openTab, sessionOf } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow, type Session, session, webContents } from "electron";
import { eraseProfile, sitesIn } from "../../src/main/profile-data.ts";
import { HIDDEN, NO_LINE, openChild, type Run } from "./tab-scheme.ts";

/** A made-up second profile. */
const WORK = "0f8fad5b-d9cb-469f-a165-70867728950e";

/** What a tab asks of an app that has no turn and no held form. */
const QUIET = {
  personDrives: () => true,
  agentHas: () => false,
  noMoreBoxes: () => "",
  forms: NO_LINE,
  downloads: () => undefined,
};

/** What changes a session, as opposed to what only reads it. */
const SETS = /^(?:set|on|once|add|enable|disable|register|allow|load|protocol)/;

/** Notes in `calls` the name of each call on `target` that sets it up. */
function noted(target: object, calls: string[], prefix = ""): void {
  const known = new Set<string>();
  for (let from: object | null = target; from !== null; from = Object.getPrototypeOf(from)) {
    for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(from))) {
      if (typeof value !== "function" || !SETS.test(name) || known.has(name)) continue;
      known.add(name);
      const note = (...given: unknown[]): unknown => {
        const event = typeof given[0] === "string" ? ` ${given[0]}` : "";
        calls.push(`${prefix}${name}${event}`);
        return Reflect.apply(value, target, given);
      };
      Object.defineProperty(target, name, { value: note, configurable: true, writable: true });
    }
  }
}

function notedSession(profile: string): { own: Session; calls: string[] } {
  const own = session.fromPartition(partitionOf(profile));
  const calls: string[] = [];
  noted(own, calls);
  // Electron gives another object for it at each read, so the one noted takes its place.
  const requests = own.webRequest;
  noted(requests, calls, "webRequest.");
  Object.defineProperty(own, "webRequest", { value: requests });
  return { own, calls };
}

/** What each page of `tab` says of its locks, and what its session answers. */
async function looksOf(tab: BrowserTab, page: string) {
  const loaded = once(tab.page, "did-finish-load");
  await tab.open(new URL("/account", page));
  await loaded;
  const child = await openChild(tab.page);
  const asks = 'Notification.requestPermission().then((said) => [said, "require" in globalThis])';
  const agent = "navigator.userAgent";
  return {
    ownSession: tab.page.session === sessionOf(tab.profile),
    childShares: child.session === tab.page.session,
    asked: await tab.page.executeJavaScript(asks, true),
    childAsked: await child.executeJavaScript(asks, true),
    chrome: (await tab.page.executeJavaScript(agent)) === app.userAgentFallback,
    childChrome: (await child.executeJavaScript(agent)) === app.userAgentFallback,
  };
}

/** The file a page of `tab` downloads goes where the tab places it. */
async function downloads(tab: BrowserTab, page: string, came: () => string | undefined) {
  const ended = once(tab.page.session, "will-download");
  await tab.open(new URL("/cv.pdf", page));
  await ended;
  return came();
}

/** How many pages `tab` has, and how many are left once it is thrown away. */
async function leftBy(tab: BrowserTab) {
  const own = tab.page.session;
  const its = () => webContents.getAllWebContents().filter((one) => one.session === own);
  const before = its();
  const over = Promise.all(before.map((one) => once(one, "destroyed")));
  tab.discard();
  await over;
  return [before.length, its().length];
}

/** What the site's page finds kept in a new tab of the second profile. */
async function keptIn(window: BrowserWindow, page: string): Promise<unknown> {
  const tab = openTab(window, { ...QUIET, profile: WORK, onState: () => undefined });
  const loaded = once(tab.page, "did-finish-load");
  await tab.open(new URL("/account", page));
  await loaded;
  const kept: unknown = await tab.page.executeJavaScript('localStorage.getItem("kept")');
  tab.discard();
  return kept;
}

/** Deletes the profile's data, and gives what stayed of it after a delete whose time was over. */
async function erases(): Promise<unknown> {
  const over = new Error("The time of the delete was over");
  const late = await eraseProfile(WORK, AbortSignal.abort(over)).then(
    () => "erased",
    (cause: unknown) => {
      if (cause !== over) throw cause;
      return sitesIn(WORK);
    },
  );
  await eraseProfile(WORK);
  return late;
}

export async function profilesOfTab({ page, result }: Run): Promise<void> {
  const window = new BrowserWindow(HIDDEN);
  const seen: Record<string, unknown> = {};
  const tabs: BrowserTab[] = [];
  const reports: string[] = [];
  for (const [name, profile] of [
    ["first", FIRST_PROFILE],
    ["work", WORK],
  ] as const) {
    const { calls } = notedSession(profile);
    let file: string | undefined;
    const tab = openTab(window, {
      ...QUIET,
      profile,
      onState: () => reports.push(name),
      downloads: (coming) => {
        file = coming.name;
        return undefined;
      },
    });
    const setUp = calls.toSorted();
    const looks = await looksOf(tab, page);
    seen[name] = { setUp, ...looks, download: await downloads(tab, page, () => file) };
    tabs.push(tab);
  }
  const [first, work] = tabs;
  if (first === undefined || work === undefined) throw new Error("A profile has no tab");
  // The person signs in to one site in the first profile alone.
  const url = new URL("/", page).href;
  await first.page.session.cookies.set({
    url,
    name: "session",
    value: "made-up",
    expirationDate: Date.now() / 1000 + 3600,
  });
  const cookies = await Promise.all(tabs.map((tab) => tab.page.session.cookies.get({ url })));
  await work.page.session.cookies.set({ url, name: "session", value: "made-up" });
  await work.page.executeJavaScript('localStorage.setItem("kept", "made-up")');
  const sites = await Promise.all([sitesIn(WORK), sitesIn(FIRST_PROFILE)]);
  reports.length = 0;
  const left = await leftBy(work);
  const late = await erases();
  const kept = await keptIn(window, page);
  const erased = await Promise.all([sitesIn(WORK), sitesIn(FIRST_PROFILE)]);
  writeFileSync(
    result,
    JSON.stringify({
      ...seen,
      sites,
      erased,
      late,
      kept,
      cookies: cookies.map((each) => each.length),
      discarded: { left, reports: reports.length, views: window.contentView.children.length },
      folders: [FIRST_PROFILE, WORK].map((id) =>
        existsSync(join(app.getPath("userData"), "Partitions", `applycalm-profile-${id}`)),
      ),
      stored: sessionOf(WORK).storagePath?.endsWith(`applycalm-profile-${WORK}`),
    }),
  );
}
