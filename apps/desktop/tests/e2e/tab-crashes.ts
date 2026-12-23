// What tab-host.ts runs for page-crash.e2e.ts: the page of a tab crashes just before the first page
// it opens shows, on each look, and the person's Reload opens that page.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { letGoJust, personLetsGo } from "@applycalm/browser-engine/agent-press";
import { openTab, type TabState } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { HIDDEN, NO_LINE, type Run } from "./tab-scheme.ts";
import { turn } from "./tab-look.ts";

/** The longest wait for a page that a reload opens. */
const BACK_MS = 10_000;

function showsForm(response: ServerResponse): void {
  response.setHeader("content-type", "text/html");
  response.end("<title>Orchard Lane</title><p>A made-up form");
}

/** A made-up site that answers its first visit only once told to. */
async function heldSite() {
  const { promise: asked, resolve } = Promise.withResolvers<ServerResponse>();
  let visits = 0;
  const server = createServer((request, response) => {
    if (request.url === "/form") visits += 1;
    if (request.url !== "/form") response.writeHead(404).end();
    else if (visits === 1) resolve(response);
    else showsForm(response);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The made-up site has no port");
  const answer = async () => showsForm(await asked);
  const address = new URL(`http://127.0.0.1:${String(at.port)}/form`);
  return { address, asked, answer, visits: () => visits, close: () => server.close() };
}

async function until(is: () => boolean): Promise<void> {
  if (is()) return;
  await turn();
  await until(is);
}

/**
 * Ends the process of `page` once its next page is on its way to it. A stopped process shows
 * nothing, so the page is still on its way as the process ends.
 */
async function endsBeforeShown(page: WebContents, answer: () => Promise<void>) {
  const gone = once(page, "render-process-gone");
  const renderer = page.getOSProcessId();
  process.kill(renderer, "SIGSTOP");
  await answer();
  await until(() => page.isLoading() && !page.isWaitingForResponse());
  process.kill(renderer, "SIGKILL");
  await gone;
  await until(() => !page.isLoading());
}

async function crashesFirst(look: "system" | "light") {
  const site = await heldSite();
  let state: TabState | undefined;
  const tab = openTab(new BrowserWindow(HIDDEN), {
    onState: (told) => {
      state = told;
    },
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  // The site takes any free port, so its address is named here.
  const seen = () => ({
    address: state?.address.replace(site.address.href, "the form"),
    crashed: state?.crashed,
  });
  try {
    // A tab with no page yet tells no page of its look, so nothing waits for that, as in browser.ts.
    if (look === "light") void tab.look("light");
    void tab.open(site.address);
    await site.asked;
    // As the person's Send it does, just before the page crashes.
    personLetsGo(tab.page, Date.now());
    await endsBeforeShown(tab.page, site.answer);
    const letGo = letGoJust(tab.page, Date.now());
    const crashed = seen();
    let loaded = false;
    // A tab with a look opens an empty page first.
    tab.page.on("did-finish-load", () => {
      loaded ||= tab.page.getURL() === site.address.href;
    });
    void tab.reload();
    const deadline = Date.now() + BACK_MS;
    await until(() => loaded || Date.now() > deadline);
    return { crashed, letGo, back: loaded ? seen() : "no page", visits: site.visits() };
  } finally {
    site.close();
  }
}

export async function crashesOfTab({ result }: Run): Promise<void> {
  const system = await crashesFirst("system");
  const light = await crashesFirst("light");
  writeFileSync(result, JSON.stringify({ system, light }));
}
