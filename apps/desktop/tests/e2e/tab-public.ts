// What tab-run.ts has the agent try off the public web: a move to an address of the person's own
// network, by its number and by a name that leads there, a move a page sends on there and a read
// of the page it reached, a move sent on to an address there where nothing answers, a read of a page that frames a page from there, and a read of a page
// that frames one from a host only a proxy reaches. The form server's own sites are the local
// ones allowed, and it is the proxy. A page whose frames reached no host at all is read.
import { once } from "node:events";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";

/** A made-up host of the person's own network, which tab-host.ts maps to the form server. */
const INTRANET = "intranet.example";

/** Waits until the tab has loaded all it is loading, so the next load starts on its own. */
async function loaded(tab: WebContents): Promise<void> {
  if (tab.isLoading()) await once(tab, "did-stop-loading");
}

/** What the agent got for each try, and the page the tab shows after the move sent on. */
export async function offPublicWeb(reader: PageReader, tab: WebContents, page: string) {
  const move = (address: string) => navigateTab(tab, reader, address, { kind: "job-link" });
  const inside = new URL("/inside-only", page);
  inside.hostname = INTRANET;
  const moved = [await move("http://10.20.30.40/jobs/12"), await move(inside.href)];
  // Sent on to an address of this computer where nothing listens, which the agent hears nothing of.
  moved.push(await move(new URL("/moves-nowhere", page).href));
  const sent = await move(new URL("/to-intranet", page).href);
  await loaded(tab);
  const sentTo = tab.getURL();
  const sentRead = await reader.snapshot();
  await tab.loadURL(new URL("/employer-inside", page).href);
  const framed = [new URL(tab.getURL()).pathname, await reader.snapshot()];
  // The frame's document came, though this computer cannot look up the host it came from.
  await tab.session.setProxy({ proxyRules: `http=${new URL(page).host}` });
  await tab.loadURL(new URL("/employer-proxied", page).href);
  framed.push(await reader.snapshot());
  await tab.session.setProxy({ mode: "direct" });
  await tab.loadURL(new URL("/employer-quiet", page).href);
  const quiet = await reader.snapshot();
  return {
    moved,
    sent: [sent, sentRead],
    sentTo,
    framed,
    quiet: "read" in quiet ? quiet.read.title : quiet,
  };
}
