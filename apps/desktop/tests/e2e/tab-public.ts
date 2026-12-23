// What tab-host.ts has the agent try off the public web, for public-web.e2e.ts: a move to an
// address of the person's own network, by its number and by a name that leads there, a move a
// page sends on there and a read of the page it reached, a move sent on to an address there where
// nothing answers and a read of the page Chromium shows for it, the same for a host no lookup
// finds, which is a dead link and not off the public web, a move a page's own script sends
// on to the person's network, to an address where nothing listens and to one that answers with no page, a page that
// sends the tab on 150 times, one that first sends it there and one that last does, a page
// reached through 19 redirects that sends the tab through 19 more, a redirect the tab stops, a
// move to the public web from a page there still loading, a read of a page that frames a page
// from there, and a read of a page that frames one from a host only a proxy reaches, and of a page
// from such a host. The form server's own sites are the local ones allowed, and it is the proxy. A
// page whose frames reached no host at all is read. Last, the tab is emptied while a page loads.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { ownLoad } from "@applycalm/browser-engine/own-load";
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

/** A move by the agent in `tab` to `address`, as to its job link. */
const moverOf = (reader: PageReader, tab: WebContents) => (address: string) =>
  navigateTab(tab, reader, address, { kind: "job-link" });

/** What the agent got for each move a page sends on, and for a read of the page a load failed at. */
async function sentOff(reader: PageReader, tab: WebContents, page: string) {
  const move = moverOf(reader, tab);
  const inside = new URL("/inside-only", page);
  inside.hostname = INTRANET;
  const moved = [await move("http://10.20.30.40/jobs/12"), await move(inside.href)];
  // Sent on to an address of this computer where nothing listens, which the agent hears nothing of.
  moved.push(await move(new URL("/moves-nowhere", page).href));
  // Chromium's page for that failed load names the address it failed at, so it is not read.
  const failedRead = await reader.snapshot();
  // Sent on to a host no lookup finds, a dead link: the move fails, and a read of the page Chromium
  // shows for it says so, with nothing of that page (Question 77).
  const dead = [await move(new URL("/to-gone", page).href), await reader.snapshot()];
  // A page that opened sends the tab on to such a host as it loads, which is a dead link too.
  dead.push(await move(new URL("/employer-gone", page).href));
  dead.push(await move(new URL("/employer-gone-fast", page).href));
  await loaded(tab);
  // Chromium sends the tab on to that name's https address itself, which asks no host anything.
  dead.push(await move(new URL("/to-gone-dev", page).href));
  // The page's own script sends the tab there as it loads, which tells the agent no more.
  moved.push(await move(new URL("/employer-leaves", page).href));
  // Or sends it to an address there that answers with no page, so no load fails and the tab keeps
  // the page that sent it.
  moved.push(await move(new URL("/employer-sends-on", page).href));
  const keptOn = new URL(tab.getURL()).pathname;
  // A page that sends the tab on more times than a move notes fails as a load sent on too often
  // does, unless a time it noted was off the public web, wherever the times it did not note led.
  const bounced = [await move(new URL("/employer-bounces", page).href)];
  await loaded(tab);
  bounced.push(await move(new URL("/employer-bounces-inside", page).href));
  await loaded(tab);
  bounced.push(await move(new URL("/employer-bounces-late", page).href));
  await loaded(tab);
  // The time it did not note led off the public web, where the tab stays for the person.
  const lateOn = new URL(tab.getURL()).hostname;
  // Sent on as often as a move notes, the last time to a host no lookup finds, the move is a dead
  // link, as one sent on fewer times is (council of off-web-ends).
  bounced.push(await move(new URL("/employer-bounces-gone", page).href));
  // A page reached through as many redirects as one load may follow, whose script sends the tab
  // through as many more, is opened.
  const hops = await move(new URL("/redirects/19/employer-hops", page).href);
  const hopped = "opened" in hops ? new URL(hops.opened.address).pathname : hops;
  return { moved, failedRead, dead, keptOn, bounced, lateOn, hopped };
}

/** What the agent got for each try, and the page the tab shows after the move sent on. */
async function offPublicWeb(reader: PageReader, tab: WebContents, page: string) {
  const move = moverOf(reader, tab);
  const off = await sentOff(reader, tab, page);
  await loaded(tab);
  // A redirect the tab stops sends it nowhere, so the move fails as a stopped one does.
  const stopped = await move(new URL("/to-mail", page).href);
  const sent = await move(new URL("/to-intranet", page).href);
  await loaded(tab);
  const sentTo = tab.getURL();
  const sentRead = await reader.snapshot();
  // The page there still loads when the agent opens a page of the public web in its place.
  const away = await move(new URL("/to-intranet-news", page).href);
  const still = [new URL(tab.getURL()).hostname, tab.isLoading()];
  const back = await move(new URL("/greenhouse", page).href);
  const left = [away, still, "opened" in back ? new URL(back.opened.address).pathname : back];
  await loaded(tab);
  await ownLoad(tab, new URL("/employer-inside", page).href);
  const framed = [new URL(tab.getURL()).pathname, await reader.snapshot()];
  const unchecked: unknown[] = [];
  // The frame's document came, though this computer cannot look up the host it came from.
  await tab.session.setProxy({ proxyRules: `http=${new URL(page).host}` });
  try {
    await ownLoad(tab, new URL("/employer-proxied", page).href);
    framed.push(await reader.snapshot());
    await ownLoad(tab, `http://proxied.example:${new URL(page).port}/greenhouse`);
    framed.push(await reader.snapshot());
    // A host this computer cannot look up that answered is one ApplyCalm could not check, so the
    // move ends as one off the public web does (Question 87): with the page opened, by sending the
    // tab on to the employer's page, with a page whose script then sends the tab to a dead host,
    // with a page that sends the tab on more times than a move notes, by sending it to the same
    // address by https, by sending the tab back to
    // itself until Chromium gives up, which a read of the page Chromium shows then ends too, and
    // with a file, last, as its download may still end the load of a move after it.
    const paths = ["", "/to-employer/greenhouse", "/employer-gone", "/employer-bounces", "/loops"];
    // Or by sending the tab on to its https address, where no lookup finds it.
    paths.splice(4, 0, "/https-only");
    for (const path of paths) {
      unchecked.push(await move(new URL(`/to-proxied${path}`, page).href));
      await loaded(tab);
    }
    unchecked.push(await reader.snapshot());
    unchecked.push(await move(new URL("/to-proxied/large.bin", page).href));
    await loaded(tab);
  } finally {
    await tab.session.setProxy({ mode: "direct" });
  }
  await ownLoad(tab, new URL("/employer-quiet", page).href);
  const quiet = await reader.snapshot();
  return {
    ...off,
    // Chromium's word for a stopped load depends on which of its events comes first.
    stopped: "failed" in stopped && STOPPED.includes(stopped.failed) ? "failed" : stopped,
    sent: [sent, sentRead],
    sentTo,
    left,
    framed,
    unchecked,
    quiet: "read" in quiet ? quiet.read.title : quiet,
    // Electron shows a failed frame as a blank page, so the read names no host that failed.
    quietSays: ["ERR_", "adverts.example", "survey.invalid"].filter(
      (word) => "read" in quiet && quiet.read.tree.includes(word),
    ),
  };
}

/** The tab's address once it is emptied while a page still loads, as its application was deleted. */
async function emptiedWhileLoading(tab: WebContents, page: string): Promise<string> {
  const parsed = once(tab, "dom-ready");
  void tab.loadURL(new URL("/slow", page).href);
  await parsed;
  await emptyPage(tab);
  return tab.getURL();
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
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  opened.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(opened.page);
  const tried = await offPublicWeb(reader, opened.page, page);
  // A reader made while the tab shows Chromium's page for a dead link, as when the person switches
  // to another application and the reader before is closed, reads it as that one did.
  await moverOf(reader, opened.page)(new URL("/to-gone", page).href);
  await reader.close();
  const switched = pageReaderFor(opened.page);
  const afterSwitch = await switched.snapshot();
  await switched.close();
  const emptied = await emptiedWhileLoading(opened.page, page);
  writeFileSync(result, `${JSON.stringify({ ...tried, afterSwitch, emptied })}\n`);
}
