// What tab-host.ts has the agent try off the public web, for public-web.e2e.ts: a move to an address of the person's own
// network, by its number and by a name that leads there, a move a page sends on there and a read
// of the page it reached, a move sent on to an address there where nothing answers and a read of
// the page Chromium shows for it, a move a page's own script sends on there, to an address where
// nothing listens and to one that answers with no page, a page that sends the tab on thirty times,
// a redirect the tab stops, a move to the public web from a page there still loading, a read of a
// page that frames a page from there, and a read of a page that frames one from a host only a
// proxy reaches. The form server's own sites are the local ones allowed, and it is the proxy. A
// page whose frames reached no host at all is read.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 800 };
// No line shows a form here, so the guard cancels each form it refuses.
const NO_LINE = { takes: () => false, held: () => undefined, ended: () => undefined };

/** What Chromium says of a load the tab stopped, as against one that failed for another cause. */
const STOPPED: readonly string[] = ["ERR_FAILED", "ERR_ABORTED"];

/** A made-up host of the person's own network, which tab-host.ts maps to the form server. */
const INTRANET = "intranet.example";

/** Waits until the tab has loaded all it is loading, so the next load starts on its own. */
async function loaded(tab: WebContents): Promise<void> {
  if (tab.isLoading()) await once(tab, "did-stop-loading");
}

/** What the agent got for each try, and the page the tab shows after the move sent on. */
async function offPublicWeb(reader: PageReader, tab: WebContents, page: string) {
  const move = (address: string) => navigateTab(tab, reader, address, { kind: "job-link" });
  const inside = new URL("/inside-only", page);
  inside.hostname = INTRANET;
  const moved = [await move("http://10.20.30.40/jobs/12"), await move(inside.href)];
  // Sent on to an address of this computer where nothing listens, which the agent hears nothing of.
  moved.push(await move(new URL("/moves-nowhere", page).href));
  // Chromium's page for that failed load names the address it failed at, so it is not read.
  const failedRead = await reader.snapshot();
  // The page's own script sends the tab there as it loads, which tells the agent no more.
  moved.push(await move(new URL("/employer-leaves", page).href));
  // Or sends it to an address there that answers with no page, so no load fails.
  moved.push(await move(new URL("/employer-sends-on", page).href));
  // A page that sends the tab on more times than a load may be sent on fails as that load does.
  const bounced = await move(new URL("/employer-bounces", page).href);
  await loaded(tab);
  // A redirect the tab stops sends it nowhere, so the move fails as a stopped one does.
  const stopped = await move(new URL("/to-mail", page).href);
  const sent = await move(new URL("/to-intranet", page).href);
  await loaded(tab);
  const sentTo = tab.getURL();
  const sentRead = await reader.snapshot();
  // The page there still loads when the agent opens a page of the public web in its place.
  const away = await move(new URL("/to-intranet-news", page).href);
  const back = await move(new URL("/greenhouse", page).href);
  const left = [away, "opened" in back ? new URL(back.opened.address).pathname : back];
  await loaded(tab);
  await tab.loadURL(new URL("/employer-inside", page).href);
  const framed = [new URL(tab.getURL()).pathname, await reader.snapshot()];
  // The frame's document came, though this computer cannot look up the host it came from.
  await tab.session.setProxy({ proxyRules: `http=${new URL(page).host}` });
  try {
    await tab.loadURL(new URL("/employer-proxied", page).href);
    framed.push(await reader.snapshot());
  } finally {
    await tab.session.setProxy({ mode: "direct" });
  }
  await tab.loadURL(new URL("/employer-quiet", page).href);
  const quiet = await reader.snapshot();
  return {
    moved,
    failedRead,
    bounced,
    // Chromium's word for a stopped load depends on which of its events comes first.
    stopped: "failed" in stopped && STOPPED.includes(stopped.failed) ? "failed" : stopped,
    sent: [sent, sentRead],
    sentTo,
    left,
    framed,
    quiet: "read" in quiet ? quiet.read.title : quiet,
    // Electron shows a failed frame as a blank page, so the read names no host that failed.
    quietSays: ["ERR_", "adverts.example", "survey.invalid"].filter(
      (word) => "read" in quiet && quiet.read.tree.includes(word),
    ),
  };
}

/** Has the agent try the above in a tab of its own on the form server's `page`, and writes what each got to `result`. */
export async function publicOfTab({
  page,
  result,
}: {
  page: string;
  result: string;
}): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const opened = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    forms: NO_LINE,
  });
  opened.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(opened.page);
  const tried = await offPublicWeb(reader, opened.page, page);
  await reader.close();
  writeFileSync(result, `${JSON.stringify(tried)}\n`);
}
