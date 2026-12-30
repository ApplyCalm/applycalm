// What tab-host.ts runs for point-apart.e2e.ts: two applications, each with its form in tabs of its
// own. The person points in the form that is on show while the agent works in the other one.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dropForms } from "@applycalm/browser-engine/held";
import { FIRST_PROFILE } from "@applycalm/browser-engine/profile-id";
import { asAgent } from "@applycalm/browser-engine/presses";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { BrowserWindow, type WebContents } from "electron";
import type { Page } from "playwright-core";
import { type ReaderManager, readerManager } from "../../src/main/job-readers.ts";
import { type KeptTabs, keptTabs } from "../../src/main/kept-tabs.ts";
import { type PagePointing, pagePointing } from "../../src/main/page-pointing.ts";
import type { PagePointEvent } from "../../src/shared/page-point.ts";
import { inPage, middleOf } from "./tab-pointed.ts";

const SIZE = { width: 900, height: 900 };
const VIEW = { x: 120, y: 60, width: 640, height: 800 };
/** The application whose filled form waits for the person, and the one the agent works on. */
const FILLED = 1;
const AT_WORK = 2;
const ask = (application: number, session: number) => ({
  application: String(application),
  session,
  colour: "#c84200",
});
/** What the agent types while the person presses, long enough for many presses between its keys. */
const TYPED = "Porto ".repeat(40).trim();

interface Host {
  readonly tabs: KeptTabs<BrowserTab>;
  readonly readers: ReaderManager;
  /** What ends the last turn of each application. */
  readonly turns: Map<number, AbortController>;
  readonly pointing: PagePointing;
  readonly told: PagePointEvent[];
  /** The application of each form a page tried to send, which was held. */
  readonly held: (number | undefined)[];
}

/** Starts a turn of `application` in the tabs it takes, with a reader of their first page. */
async function startsTurn({ tabs, readers, turns }: Host, application: number) {
  const tab = tabs.take(application);
  const turn = new AbortController();
  turns.set(application, turn);
  const reader = await readers.readerFor(application, tab.page, turn.signal);
  return { tab, reader };
}

/** Gives the agent of `application` a tab with its form open, read by its reader. */
async function atWork(host: Host, application: number, address: string) {
  // A page is of the application that has the tab as it opens, so the tab is its own first.
  const { tab, reader } = await startsTurn(host, application);
  const { page, open, place } = tab;
  place(VIEW);
  const loaded = once(page, "did-finish-load");
  await open(new URL(`${address}?${application}`));
  await loaded;
  await reader.snapshot();
  return { page, reader };
}

/** Whether the agent can still act by its last read. */
const actsBy = async (reader: PageReader): Promise<boolean> =>
  (await reader.inRead(() => Promise.resolve(true))) ?? false;

/** Presses Submit in `page` as the person does, by mouse and by key, once the tab heard it. */
async function pressesSubmit(page: WebContents) {
  const at = await middleOf(page, "send");
  const heard = once(page, "before-mouse-event");
  for (const type of ["mousePressed", "mouseReleased"]) {
    const press = { type, ...at, button: "left", buttons: 1, clickCount: 1 };
    // The page never answers what the app takes from it.
    void page.debugger.sendCommand("Input.dispatchMouseEvent", press).catch(() => undefined);
  }
  await heard;
  for (const type of ["keyDown", "keyUp"] as const) page.sendInputEvent({ type, keyCode: "Enter" });
  await new Promise(setImmediate);
}

/** The agent types in its form while the person points at the other and presses Submit there. */
async function besideWork(host: Host, filled: WebContents, work: Working) {
  const { pointing, readers, told, turns } = host;
  const { signal } = turns.get(AT_WORK) ?? new AbortController();
  const began = await pointing.begin(ask(FILLED, 1));
  const doing = { types: true };
  const no = await middleOf(work.page, "no");
  const types = async (tab: Page) => {
    await tab.locator("#city").fill("");
    await tab.locator("#city").focus();
    await tab.keyboard.type(TYPED);
    doing.types = false;
    await tab.mouse.click(no.x, no.y);
  };
  // The presses go through the debugger, which is on the page once the pointing read it.
  pointing.pointer()?.step(1);
  while (told.length === 0) await new Promise(setImmediate);
  const act = work.reader.inRead((tab) => asAgent(work.page, () => types(tab)));
  let pressed = 0;
  while (doing.types) {
    await pressesSubmit(filled);
    pressed += 1;
  }
  await act;
  while (!told.some(({ kind }) => kind === "picked")) await new Promise(setImmediate);
  const picked = told.find((one) => one.kind === "picked");
  return {
    began,
    many: pressed > 5,
    picked: picked?.kind === "picked" ? picked.field.question : undefined,
    ended: told.some(({ kind }) => kind === "ended"),
    whole: (await inPage(work.page, "document.getElementById('city').value")) === TYPED,
    answer: await inPage(work.page, "document.querySelector('[name=work]:checked').value"),
    sameReader: (await readers.readerFor(AT_WORK, work.page, signal)) === work.reader,
    actsBy: await actsBy(work.reader),
    heard: await inPage(filled, "heard"),
    owners: [filled, work.page].map(({ id }) => tabOwners.ownerOf(id)),
  };
}

type Working = Awaited<ReturnType<typeof atWork>>;

/** Each page sends its form by itself while the person points, after their presses. */
async function sendsAlone({ held }: Host, pages: readonly WebContents[]) {
  for (const page of pages) {
    const before = held.length;
    const left = once(page, "did-navigate").then(() => "left");
    await inPage(page, "document.querySelector('form').requestSubmit()");
    while (held.length === before) {
      if ((await Promise.race([left, new Promise(setImmediate)])) === "left") break;
    }
  }
  dropForms();
  return [...held];
}

/** What ends a pointing: another tab on show, another application open, and none begins there. */
async function ends(host: Host, filled: WebContents, working: WebContents) {
  const { pointing, told } = host;
  const saidBy = async (act: () => unknown) => {
    const before = told.length;
    await act();
    return told.slice(before).filter(({ kind }) => kind === "ended");
  };
  const switched = await saidBy(() => pointing.shows(working));
  const hidden = await pointing.begin(ask(FILLED, 2));
  pointing.shows(filled);
  const back = await pointing.begin(ask(FILLED, 3));
  const opened = await saidBy(() => pointing.opens(FILLED));
  const other = await saidBy(() => pointing.opens(AT_WORK));
  return { switched, hidden, back, opened, other };
}

/**
 * The turn of the application the person points in begins, beside the one at work or once `over`,
 * and the pointing goes on.
 */
async function turnBegins(host: Host, before: PageReader, over: boolean) {
  const { pointing, told, turns } = host;
  const began = await pointing.begin(ask(FILLED, over ? 5 : 4));
  await before.snapshot();
  if (over) turns.get(AT_WORK)?.abort();
  const { reader } = await startsTurn(host, FILLED);
  await reader.snapshot();
  const from = told.length;
  pointing.pointer()?.step(1);
  while (told.length === from) await new Promise(setImmediate);
  const [said] = told.slice(from);
  pointing.stop();
  const acts = [await actsBy(reader), await actsBy(before)];
  turns.get(FILLED)?.abort();
  return { began, said: said?.kind, actsBy: acts };
}

/**
 * The person had the tab before the turn, so it is theirs again after it, and they open a page
 * there. The reader the turn left reads no page of theirs, and their press to read it once does.
 */
async function readsAfterTurn({ tabs, readers }: Host, page: WebContents, address: string) {
  tabOwners.bindPersons(page.id, FILLED);
  const loaded = once(page, "did-finish-load");
  await tabs.of(FILLED)?.open(new URL(`${address}?list`));
  await loaded;
  const read = await readers.readOnce(page, (reader) =>
    reader.aside((_tab, seen) => Promise.resolve(new URL(seen.address).search)),
  );
  return "value" in read ? read.value : "refused";
}

function hostOn(window: BrowserWindow): Host {
  const [told, held]: [PagePointEvent[], (number | undefined)[]] = [[], []];
  const turns = new Map<number, AbortController>();
  const open = (profile: string) => {
    const tab: BrowserTab = openTab(window, {
      profile,
      takesMouse: (page, mouse) => pointing.takesMouse(page, mouse),
      takesKey: (input) => pointing.takesKey(input),
      onState: () => undefined,
      downloads: () => undefined,
      personDrives: () => true,
      agentHas: () => false,
      noMoreBoxes: () => "",
      forms: {
        takes: () => true,
        held: () => void held.push(tabOwners.ownerOf(tab.page.id)),
        ended: () => undefined,
      },
    });
    return tab;
  };
  const tabs: KeptTabs<BrowserTab> = keptTabs(
    {
      most: 5,
      open,
      close: (tab) => tab.discard(),
      profileOf: () => FIRST_PROFILE,
      alone: () => true,
      looked: () => false,
      undoing: () => false,
      held: () => false,
      given: () => undefined,
    },
    {
      holds: (application) => application === FILLED,
      works: (application) => turns.get(application)?.signal.aborted === false,
      holdsForm: () => false,
    },
    () => [],
    () => undefined,
  );
  const kept = { kept: tabs, heldForms: () => new Set<string>() };
  const readers = readerManager(() => undefined, kept);
  const pointing = pagePointing({
    reads: readers.personReads,
    tell: (event) => void told.push(event),
    onEscape: () => undefined,
    now: () => 0,
    turned: () => undefined,
  });
  return { tabs, readers, turns, pointing, told, held };
}

export async function pointApartOnTab(run: { readonly page: string; readonly result: string }) {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const host = hostOn(window);
  const address = run.page.replace("#apart", "");
  const filled = await atWork(host, FILLED, address);
  host.turns.get(FILLED)?.abort();
  const work = await atWork(host, AT_WORK, address);
  host.tabs.of(AT_WORK)?.place(undefined);
  host.tabs.of(FILLED)?.place(VIEW);
  host.pointing.opens(FILLED);
  host.pointing.shows(filled.page);
  const beside = await besideWork(host, filled.page, work);
  const alone = await sendsAlone(host, [filled.page, work.page]);
  const ended = await ends(host, filled.page, work.page);
  const both = await turnBegins(host, work.reader, false);
  const turn = await turnBegins(host, work.reader, true);
  const list = await readsAfterTurn(host, filled.page, address);
  writeFileSync(run.result, JSON.stringify({ beside, alone, ended, both, turn, list }));
  window.destroy();
}
