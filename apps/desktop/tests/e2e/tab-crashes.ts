// What tab-host.ts runs for page-crash.e2e.ts: the page of a tab crashes just before the first page
// it opens shows, on each look, and the person's Reload opens that page unless its job was deleted.
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { letGoJust, personLetsGo } from "@applycalm/browser-engine/agent-press";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { crashStops, ownPage } from "@applycalm/browser-engine/page-owners";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { openTab, type TabState } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { reloadsOfTab, until } from "./tab-crash-reloads.ts";
import { HIDDEN, NO_LINE, type Run } from "./tab-scheme.ts";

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

/** A tab on `look` that the person sent to `site`, and what the pane is told of it. */
function sentTab(look: "system" | "light", site: URL) {
  let state: TabState | undefined;
  const stops: boolean[] = [];
  const tab = openTab(new BrowserWindow(HIDDEN), {
    onCrash: () => stops.push(...[1, 2].map((job) => crashStops(tab.page, job))),
    onState: (told) => {
      state = told;
    },
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  // A tab with no page yet tells no page of its look, so nothing waits for that, as in browser.ts.
  if (look === "light") void tab.look("light");
  tabOwners.bindPrimary(tab.page.id, 1);
  void tab.open(site);
  // The site takes any free port, so its address is named here.
  const seen = () => ({
    address: state?.address.replace(site.href, "the form"),
    crashed: state?.crashed,
  });
  return { tab, seen, stops };
}

async function crashesFirst(look: "system" | "light") {
  const site = await heldSite();
  const { tab, seen, stops } = sentTab(look, site.address);
  try {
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
    return { crashed, letGo, stops, back: loaded ? seen() : "no page", visits: site.visits() };
  } finally {
    site.close();
  }
}

/** The job whose link is `site` is deleted after its page crashed before it first showed. */
async function deletedFirst(look: "system" | "light") {
  const site = await heldSite();
  const { tab, seen } = sentTab(look, site.address);
  try {
    await site.asked;
    await endsBeforeShown(tab.page, site.answer);
    // As job-delete.ts does, which empties the first tab only when its page is the job's.
    if (ownPage(tab.page, 1, [site.address.href])) await emptyPage(tab.page);
    const { crashed = false } = seen();
    await tab.reload();
    await until(() => !tab.page.isLoading());
    return { crashed, visits: site.visits() };
  } finally {
    site.close();
  }
}

export async function crashesOfTab({ result }: Pick<Run, "result">): Promise<void> {
  const system = await crashesFirst("system");
  const light = await crashesFirst("light");
  const deleted = { system: await deletedFirst("system"), light: await deletedFirst("light") };
  await reloadsOfTab(result);
  const reloaded: unknown = JSON.parse(readFileSync(result, "utf8"));
  writeFileSync(result, JSON.stringify({ system, light, deleted, reloaded }));
}
