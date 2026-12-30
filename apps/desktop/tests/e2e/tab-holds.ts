// What tab-host.ts runs for holds.e2e.ts: how the hold after a press of the agent's lasts and ends,
// and what a page can carry past it, on an employer's own form, which no playbook knows.
import { personActs, pressOn } from "@applycalm/browser-engine/agent-press";
import { framesOf } from "@applycalm/browser-engine/frames";
import { dropForms, sendForm } from "@applycalm/browser-engine/held";
import { reachedFrom } from "@applycalm/browser-engine/reach";
import type { WebContents } from "electron";
import {
  actOn,
  HOUR_MS,
  inPage,
  openApart,
  personSubmits,
  pressesOf,
  type Run,
  sitesOf,
  stays,
  type Tab,
  WORKS,
} from "./tab-press.ts";

const holds = ({ page }: Tab): boolean => pressOn(page, Date.now() + HOUR_MS);
const click = (tab: Tab, name: string) => actOn(tab, { kind: "click", name });
const nextHeld = (tab: Tab) => new Promise<void>((done) => tab.waiting.push(done));

/** Ends once `page`, which tries again to send as it leaves, shows what `move` opens. */
async function shows(page: WebContents, move: () => unknown): Promise<void> {
  await inPage(page, "window.retries = true");
  const loaded = new Promise<void>((done) => page.once("did-finish-load", () => done()));
  await move();
  await loaded;
}

/** The person presses Back and Reload, which show no page, one that asks to stay, and a new one. */
async function reloads(tab: Tab) {
  const { page, controls } = tab;
  await click(tab, "Next section");
  // There is no page to go back to.
  controls.back();
  const asked = new Promise<void>((done) => page.once("will-prevent-unload", () => done()));
  // A page can ask to stay only once the person used it.
  await page.executeJavaScript("window.stays = true", true);
  await controls.reload();
  await asked;
  await inPage(page, "window.stays = false");
  await shows(page, () => inPage(page, 'location.href = "/holds?step=2"; null'));
  const itself = holds(tab);
  await shows(page, () => controls.reload());
  const reloaded = holds(tab);
  // Only the person's act in the page lets it send where it was stopped before. What it sent as it
  // left goes first, as one line holds all that a tab's scripts send.
  dropForms();
  const again = nextHeld(tab);
  await inPage(page, 'quietly(post("/applications")); null');
  await again;
  await shows(page, () => inPage(page, 'location.href = "/holds"; null'));
  dropForms();
  personActs(page);
  tab.held.splice(0);
  return { itself, reloaded };
}

/** A request held with another, which its page ends itself before the person lets both go. */
async function ends(tab: Tab) {
  await click(tab, "Save and continue");
  await inPage(tab.page, "window.endsSecond()");
  sendForm(tab.held.at(-1)?.id ?? "");
  await inPage(tab.page, 'fetch("/links").then(() => null)');
  personActs(tab.page);
  return sitesOf(tab);
}

/** Two requests for two sites. The person lets the first go, and the page goes on there. */
async function spreads(tab: Tab) {
  await click(tab, "Next subject");
  const second = nextHeld(tab);
  sendForm(tab.held.at(-1)?.id ?? "");
  await second;
  const goesOn = await inPage(tab.page, 'post("/parts").then(() => true)');
  const still = holds(tab);
  dropForms();
  personActs(tab.page);
  return { goesOn, still, sites: sitesOf(tab) };
}

/** A draft and the form it is for, in the order they leave once the person lets them go. */
async function drafts(tab: Tab) {
  const { webRequest } = tab.page.session;
  const both = new Promise<void>((done) => tab.waiting.push(() => tab.waiting.push(done)));
  await click(tab, "Save and proceed");
  await both;
  const order: string[] = [];
  const left = new Promise<void>((done) => {
    webRequest.onSendHeaders(({ method, url }) => {
      if (order.push(`${method} ${new URL(url).pathname}`) === 2) done();
    });
  });
  sendForm(tab.held.at(-1)?.id ?? "");
  await left;
  webRequest.onSendHeaders(null);
  personActs(tab.page);
  tab.held.splice(0);
  return order;
}

/** A press that stands still, and what another tab of the site was stopped from sending before. */
async function freezes(tab: Tab) {
  const other = await openApart(tab, `${tab.run.page}#hears`);
  const heard = nextHeld(tab);
  await click(tab, "Next unit");
  await heard;
  const first = tab.held.at(-1)?.id ?? "";
  await click(tab, "Next question");
  const woke = await inPage(tab.page, "window.woke");
  sendForm(first);
  const kept = await inPage(other, "window.told");
  dropForms();
  personActs(tab.page);
  tab.held.splice(0);
  other.close();
  return { woke, kept };
}

/** The person submits a form its worker sends, just after a press of the agent's. */
async function submits(tab: Tab) {
  const other = await openApart(tab, tab.run.page);
  await inPage(tab.page, WORKS);
  const answer = await click(tab, "Next stage");
  await personSubmits(tab.page);
  const sent = await inPage(tab.page, "window.submitted");
  personActs(tab.page);
  other.close();
  return { answer, sent };
}

/** Runs `script` in the frame that `page` shows of another site. */
function inFrame(page: WebContents, script: string): Promise<unknown> {
  const frame = framesOf(page).find(({ url }) => url.endsWith("#framed"));
  if (frame === undefined) throw new Error("The page shows no frame");
  return frame.executeJavaScript(script);
}

/** Frames of one site in pages of one domain and of another, and a page of that domain alone. */
async function frames(tab: Tab) {
  const plain = (host: string) => tab.run.page.replace("127.0.0.1", host);
  const at = (host: string) => `${plain(host)}#frames`;
  const near = await openApart(tab, at("jobs.orchard.example"));
  const other = await openApart(tab, at("careers.orchard.example"));
  const apart = await openApart(tab, at("127.0.0.1"));
  // It shares only the cookies of the domain with the others.
  const bare = await openApart(tab, plain("talent.orchard.example"));
  const hears = inFrame(near, "window.hears");
  await inFrame(apart, 'window.says("apart")');
  await inFrame(other, 'window.says("near")');
  const heard = await hears;
  const reached = reachedFrom(near);
  const [others, bares] = [reached.includes(other), reached.includes(bare)];
  const seen = { heard, near: others, bare: bares, apart: reached.includes(apart) };
  for (const each of [near, other, apart, bare]) each.close();
  return seen;
}

async function holdsIn(tab: Tab) {
  return {
    reloads: await reloads(tab),
    adds: await stays(tab, "Continue to questions"),
    pictured: await stays(tab, "Continue to the map"),
    shadowed: await stays(tab, "Next letter"),
    ends: await ends(tab),
    spreads: await spreads(tab),
    drafts: await drafts(tab),
    freezes: await freezes(tab),
    submits: await submits(tab),
    frames: await frames(tab),
  };
}

export const holdsOfTab = (run: Run): Promise<void> => pressesOf(run, holdsIn);
