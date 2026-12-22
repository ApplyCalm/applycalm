// The first tab passes from one application to the next with the page before still in its history.
// A read of the second's page, which the site's redirect led to, gives that page, and one during
// which the tab goes back gives nothing of the first's (ARCHITECTURE §4.5). Made-up pages only.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { followPages, opensPage } from "@applycalm/browser-engine/page-owners";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { BrowserWindow } from "electron";

const [FIRST, SECOND] = [901, 902];
const PAGES = new Map([
  ["/oak", "Oak Orchard form, Rana"],
  ["/fern", "Fern Library form"],
]);

async function servePages() {
  const server = createServer((request, answer) => {
    const words = PAGES.get(request.url ?? "");
    if (words === undefined) answer.writeHead(302, { location: "/fern" });
    else answer.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    answer.end(words === undefined ? "" : `<!doctype html><title>Form</title><h1>${words}</h1>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(typeof address === "object" && address !== null);
  return { origin: `http://127.0.0.1:${String(address.port)}`, server };
}

/** `local` holds the sites on this computer the host's agent may read. */
export async function wentBackDuringRead(local: readonly string[]) {
  const { origin, server } = await servePages();
  allowLocalSites([...local, origin]);
  const window = new BrowserWindow({ show: false });
  const page = window.webContents;
  const opens = async (application: number, url: string) => {
    tabOwners.bindPrimary(page.id, application);
    opensPage(page, url, "agent");
    await page.loadURL(url);
    return pageReaderFor(page, undefined, [], application);
  };
  followPages(page);
  try {
    const first = await opens(FIRST, `${origin}/oak`);
    assert.match(JSON.stringify(await first.snapshot()), /Oak Orchard/);
    await first.close();
    const second = await opens(SECOND, `${origin}/sent|on`);
    assert.match(JSON.stringify(await second.snapshot()), /Fern Library/);
    await second.close();
    const again = pageReaderFor(page, undefined, [], SECOND);
    const back = new Promise<void>((resolve) => page.once("did-navigate", () => resolve()));
    // The reader has asked whose page it is by the time it connects, and waits for no load then.
    page.debugger.once("message", () => page.navigationHistory.goBack());
    const [read] = await Promise.all([again.snapshot(), back]);
    assert.equal(page.getURL(), `${origin}/oak`);
    assert.doesNotMatch(JSON.stringify(read), /Oak Orchard/);
    assert.deepEqual(await again.snapshot(), { refused: "no_page" });
    await again.close();
  } finally {
    tabOwners.forget(page.id);
    window.destroy();
    allowLocalSites(local);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
