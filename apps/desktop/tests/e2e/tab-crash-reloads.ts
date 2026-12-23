// What Reload opens in a tab whose page crashed with nothing to show, for tab-crashes.ts: never an
// address the page before went to by itself, whose form waits, nor one of a deleted job.
import { once } from "node:events";
import { createServer } from "node:http";
import { emptyPage } from "@applycalm/browser-engine/first-page";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import type { TabState } from "@applycalm/browser-engine/tab";
import { app, type WebContents } from "electron";
import { turn } from "./tab-look.ts";
import { actOn, inPage, pressesOf, type Tab } from "./tab-press.ts";

const STEP = `<title>Orchard Lane</title><form action="/apply" target="_blank">
<label>Full name <input name="name"></label><button>Next step</button></form>`;

/** A made-up site with a step of a form that carries its fields in the address. */
async function stepSite() {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url ?? "");
    response.setHeader("content-type", "text/html");
    response.end(STEP);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The made-up site has no port");
  const site = `http://127.0.0.1:${String(at.port)}`;
  return { site, asked, close: () => server.close() };
}

export async function until(is: () => boolean): Promise<void> {
  if (is()) return;
  await turn();
  await until(is);
}

async function crashes(page: WebContents): Promise<void> {
  const gone = once(page, "render-process-gone");
  page.forcefullyCrashRenderer();
  await gone;
}

/** The agent's step opened a tab whose form waits for the person, and that tab's page crashed. */
async function heldStep(tab: Tab, asked: string[]) {
  const opened = new Promise<WebContents>((done) => {
    app.once("web-contents-created", (_event, made) => done(made));
  });
  const held = new Promise<void>((done) => tab.waiting.push(done));
  await actOn(tab, { kind: "type", name: "Full name" });
  await actOn(tab, { kind: "click", name: "Next step" });
  const child = await opened;
  await held;
  tab.controls.show(1);
  await crashes(child);
  void tab.controls.reload();
  // What the site answers the first tab comes after what the reload sent before it.
  for (const _ of [1, 2, 3]) await inPage(tab.page, 'fetch("/links").then(() => null)');
  child.close();
  const sent = asked.splice(0).filter((one) => one.startsWith("/apply"));
  return { waits: tab.held.splice(0).length > 0, sent };
}

/** The job of the page in the tab was deleted, which emptied the tab, and its empty page crashed. */
async function emptied(tab: Tab, asked: string[], told: () => TabState | undefined) {
  tab.controls.show(0);
  await emptyPage(tab.page);
  await crashes(tab.page);
  await until(() => !tab.page.isLoading());
  const { crashed = false } = told() ?? {};
  await tab.controls.reload();
  await until(() => !tab.page.isLoading());
  return { crashed, asked: asked.splice(0) };
}

/** Both on one tab, whose results go to `result`. */
export async function reloadsOfTab(result: string): Promise<void> {
  const { site, asked, close } = await stepSite();
  allowLocalSites([site]);
  let state: TabState | undefined;
  const told = () => state;
  const onState = (now: TabState) => {
    state = now;
  };
  try {
    await pressesOf(
      { page: `${site}/step`, result },
      async (tab) => ({
        heldStep: await heldStep(tab, asked),
        emptied: await emptied(tab, asked, told),
      }),
      { onState },
    );
  } finally {
    close();
  }
}
