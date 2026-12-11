// What tab-run.ts has the agent try off the public web: a move to an address of the person's own
// network, by its number and by a name that leads there, a move a page sends on there, and a read
// of a page that frames a page from there. The form server's own sites are the local ones allowed.
import { navigateTab } from "@applycalm/browser-engine/navigate";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";

/** A made-up host of the person's own network, which tab-host.ts maps to the form server. */
const INTRANET = "intranet.example";

/** What the agent got for each try, and the page the tab shows after the move sent on. */
export async function offPublicWeb(reader: PageReader, tab: WebContents, page: string) {
  const move = (address: string) => navigateTab(tab, reader, address, { kind: "job-link" });
  const inside = new URL("/inside-only", page);
  inside.hostname = INTRANET;
  const byNumber = await move("http://10.20.30.40/jobs/12");
  const byName = await move(inside.href);
  const sent = await move(new URL("/to-intranet", page).href);
  const sentTo = tab.getURL();
  await tab.loadURL(new URL("/employer-inside", page).href);
  const framed = await reader.snapshot();
  return { byNumber, byName, sent, sentTo, framed };
}
