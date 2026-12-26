// What tab-host.ts runs for point-busy.e2e.ts: a person who points presses Submit on a form that
// really sends, while the agent types and clicks in it, while the pointing still waits to begin,
// and as it ends by itself. It gives what the page heard, and what became of the form.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dropForms, type HeldForm } from "@applycalm/browser-engine/held";
import { asAgent, personPoints } from "@applycalm/browser-engine/presses";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { BrowserWindow, type Input, type WebContents } from "electron";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { type PagePointing, pagePointing } from "../../src/main/page-pointing.ts";
import type { PagePointEvent } from "../../src/shared/page-point.ts";

const SIZE = { width: 900, height: 900 };
const VIEW = { x: 120, y: 60, width: 640, height: 800 };
const APPLICATION = 7;
const ask = (session: number) => ({ application: "7", session, colour: "#c84200" });
/** What the agent types while the person presses, long enough for many presses between its keys. */
const TYPED = "Porto ".repeat(60).trim();

const Spot = Schema.Struct({ x: Schema.Number, y: Schema.Number });
const readSpot = Schema.decodeUnknownSync(Spot);
type Spot = typeof Spot.Type;

interface Host {
  readonly tab: BrowserTab;
  readonly page: WebContents;
  /** Another page than the tab's. */
  readonly other: WebContents;
  readonly open: () => Promise<void>;
  readonly pointing: PagePointing;
  readonly told: PagePointEvent[];
  readonly held: HeldForm[];
  /** What the pointing said of itself each time it told that it turned. */
  readonly turned: boolean[];
  /** Ends once the tab holds its first form. */
  readonly firstHeld: Promise<void>;
  /** The reader the pointing asks for, once it is given one. */
  reads: () => Promise<PageReader | undefined>;
  now: number;
}

const inPage = (page: WebContents, code: string): Promise<unknown> =>
  page.mainFrame.executeJavaScript(code);

/** The middle of the element `id` in the page's window, in its own pixels. */
const middleOf = async (page: WebContents, id: string): Promise<Spot> =>
  readSpot(
    await inPage(
      page,
      `(() => { const b = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
    ),
  );

/** Leaves what the app takes unanswered, as the page never answers it. */
const sends = (page: WebContents, method: string, params: object) =>
  void page.debugger.sendCommand(method, params).catch(() => undefined);

/** Presses at `at` as the person's mouse does, once the tab heard it. */
async function presses(page: WebContents, at: Spot, button = { button: "left", buttons: 1 }) {
  const heard = once(page, "before-mouse-event");
  for (const type of ["mousePressed", "mouseReleased"])
    sends(page, "Input.dispatchMouseEvent", { type, ...at, ...button, clickCount: 1 });
  await heard;
  // The tab can hear it as it is sent, and the agent and the page then need their own turn.
  await new Promise(setImmediate);
}

/** Presses Enter as the person's keyboard does. A key sent through the debugger skips the app. */
function entersKey(page: WebContents) {
  for (const type of ["keyDown", "keyUp"] as const) page.sendInputEvent({ type, keyCode: "Enter" });
}

/** The mouse's part of what the page heard, and how often it heard Enter. */
const heardOn = (page: WebContents) =>
  inPage(page, "({ mouse: heard.filter((one) => /mouse|click|submit/.test(one)), enters })");

const COUNTS_ENTER =
  "globalThis.enters = 0; addEventListener('keydown', (event) => { if (event.key === 'Enter') enters += 1; }, true); 0";

/** The agent types and then presses "No" on a zoomed page, while the person presses Submit. */
async function whileTyping(host: Host, reader: PageReader) {
  const { page, open, pointing, told } = host;
  await open();
  page.setZoomFactor(1.25);
  await reader.snapshot();
  await inPage(page, COUNTS_ENTER);
  const [submit, no] = [await middleOf(page, "send"), await middleOf(page, "no")];
  host.reads = () => Promise.resolve(reader);
  const began = await pointing.begin(ask(1));
  const doing = { types: true };
  const types = async (tab: Page) => {
    await tab.locator("#city").fill("");
    await tab.locator("#city").focus();
    await tab.keyboard.type(TYPED);
    doing.types = false;
    await tab.mouse.click(no.x, no.y);
  };
  const act = reader.inRead((tab) => asAgent(page, () => types(tab)));
  let pressed = 0;
  while (doing.types) {
    await presses(page, submit);
    entersKey(page);
    pressed += 1;
  }
  await act;
  // A pick waits for the agent's own read of the page to end.
  while (!told.some(({ kind }) => kind === "picked")) await new Promise(setImmediate);
  const heard = await heardOn(page);
  const city = await inPage(page, "document.getElementById('city').value");
  const answer = await inPage(page, "document.querySelector('[name=work]:checked').value");
  pointing.stop();
  page.setZoomFactor(1);
  return { began, many: pressed > 20, heard, whole: city === TYPED, answer };
}

/** What `work` gives. It fails as soon as the page sent a form, whose page `work` could wait for. */
const sendsNoForm = <A>({ firstHeld }: Host, work: Promise<A>): Promise<A> =>
  Promise.race([
    work,
    firstHeld.then(() => Promise.reject(new Error("A press meant to point sent the form"))),
  ]);

/** Another button than the one that clicks picks nothing, and the page hears none of it either. */
async function otherButtons({ page, open, pointing, told }: Host) {
  await open();
  const submit = await middleOf(page, "send");
  await pointing.begin(ask(2));
  const before = told.length;
  await presses(page, submit, { button: "right", buttons: 2 });
  await presses(page, submit, { button: "middle", buttons: 4 });
  // Each press waits for the one before, so once this one picks, the others picked nothing.
  while (!told.slice(before).some(({ kind }) => kind === "picked")) await presses(page, submit);
  await inPage(page, "0");
  const picks = told.slice(before).filter(({ kind }) => kind === "picked");
  const heard = await inPage(page, "heard");
  pointing.stop();
  return { picks: picks.length, heard };
}

/** Presses while the pointing waits for its reader, and once it ended by itself. */
async function whileWaiting(host: Host) {
  const { page, open, pointing, told, turned } = host;
  await open();
  await inPage(page, COUNTS_ENTER);
  const submit = await middleOf(page, "send");
  const reader = Promise.withResolvers<undefined>();
  host.reads = () => reader.promise;
  const begins = pointing.begin(ask(3));
  await presses(page, submit);
  entersKey(page);
  // The end of an older one is not this one's.
  pointing.stop({ application: "7", session: 2 });
  await presses(page, submit);
  const waiting = await heardOn(page);
  reader.resolve(undefined);
  const began = await begins;
  const free = pointing.takesMouse(page, { type: "mouseDown", at: submit, clicks: true });
  const [before, turnsBefore] = [told.length, turned.length];
  const again = pointing.begin(ask(4));
  pointing.moved(page);
  const takes = (on = page) =>
    pointing.takesMouse(on, { type: "mouseDown", at: submit, clicks: true });
  // A page that came on show in its place rests too, as the person's press was not meant for it.
  const rests = [takes(), takes(host.other)];
  host.now += 499;
  rests.push(takes());
  const points = [pointing.points()];
  host.now += 1;
  rests.push(takes());
  points.push(pointing.points());
  const said = { told: told.slice(before), turned: turned.slice(turnsBefore) };
  return { waiting, began, free, again: await again, ...said, rests, points };
}

/** The agent clicks "No" while the person points and the app hides the page, as Settings does. */
async function whileHidden(host: Host, reader: PageReader) {
  const { page, tab, open, pointing, told } = host;
  await open();
  await reader.snapshot();
  const no = await middleOf(page, "no");
  await pointing.begin(ask(5));
  const before = told.length;
  tab.place(undefined);
  await reader.inRead((read) => asAgent(page, () => read.mouse.click(no.x, no.y)));
  const answer = await inPage(page, "document.querySelector('[name=work]:checked').value");
  tab.place(VIEW);
  pointing.stop();
  return { answer, said: told.slice(before) };
}

const KEY: Omit<Input, "type"> = {
  key: "Enter",
  code: "Enter",
  isAutoRepeat: false,
  isComposing: false,
  shift: false,
  control: false,
  alt: false,
  meta: false,
  location: 0,
  modifiers: [],
};

/** Which presses of a key held down as a pointing ended the app takes, and then of a new press. */
async function holdsKey(host: Host) {
  const { page, open, pointing } = host;
  await open();
  host.reads = () => new Promise(() => undefined);
  const down = (more = {}) => pointing.takesKey({ ...KEY, ...more, type: "keyDown" });
  const goesOn = (key: object) => {
    host.now += 500;
    const rest = [
      down({ ...key, isAutoRepeat: true }),
      pointing.takesKey({ ...KEY, ...key, type: "keyUp" }),
    ];
    return [...rest, down(key), down({ ...key, isAutoRepeat: true })];
  };
  void pointing.begin(ask(6));
  const enter = [down()];
  pointing.moved(page);
  enter.push(...goesOn({}));
  void pointing.begin(ask(7));
  const escape = { key: "Escape", code: "Escape" };
  return { enter, escape: [down(escape), ...goesOn(escape)] };
}

/** How many forms the tab held once `act` made the page send one: none when it left. */
async function holds(host: Host, act: () => Promise<unknown>) {
  const { page, open, held } = host;
  await open();
  const before = held.length;
  const left: string[] = [];
  const leaves = (_: unknown, address: string) => void left.push(address);
  page.once("did-navigate", leaves);
  await act();
  while (held.length === before && left.length === 0) await new Promise(setImmediate);
  page.off("did-navigate", leaves);
  dropForms();
  return held.length - before;
}

/** A press that reaches the page: while the person points, during an act, and with neither. */
async function reaches(host: Host) {
  const { page } = host;
  const pressSubmit = async () => presses(page, await middleOf(page, "send"));
  const pointed = await holds(host, async () => {
    const release = personPoints(page);
    await pressSubmit();
    await inPage(page, "0");
    release();
  });
  const acting = await holds(host, () =>
    asAgent(page, async () => {
      await pressSubmit();
      await inPage(page, "0");
    }),
  );
  // The page sends the form by itself, after a press the person made before they pointed.
  const earlier = await holds(host, async () => {
    await presses(page, await middleOf(page, "city"));
    await inPage(page, "0");
    const release = personPoints(page);
    await inPage(page, "document.querySelector('form').requestSubmit()");
    release();
  });
  const alone = await holds(host, pressSubmit);
  return { pointed, acting, earlier, alone };
}

const noReader = () => Promise.resolve(undefined);

function hostOn(window: BrowserWindow, address: string): Host {
  const [told, held, turned]: [PagePointEvent[], HeldForm[], boolean[]] = [[], [], []];
  const first = Promise.withResolvers<void>();
  const pointing = pagePointing({
    reads: () => host.reads(),
    tell: (event) => void told.push(event),
    onEscape: () => undefined,
    now: () => host.now,
    turned: () => void turned.push(pointing.points()),
  });
  const tab = openTab(window, {
    takesMouse: pointing.takesMouse,
    takesKey: pointing.takesKey,
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: {
      takes: () => true,
      held: (form) => {
        held.push(form);
        first.resolve();
      },
      ended: () => undefined,
    },
  });
  const { page } = tab;
  const open = async () => {
    // The tab does not wait for the page, and the one before must be gone with what it heard.
    const loaded = once(page, "did-finish-load");
    // The end of the address names this run, and opening it again would only move within the page.
    await tab.open(new URL(address.replace("#busy", "")));
    await loaded;
    pointing.shows(page);
  };
  const other = window.webContents;
  const firstHeld = first.promise;
  const parts = { tab, page, other, open, pointing, told, held, turned, firstHeld };
  const host: Host = { ...parts, reads: noReader, now: 1_000 };
  return host;
}

export async function pointBusyOnTab(run: { readonly page: string; readonly result: string }) {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const host = hostOn(window, run.page);
  tabOwners.bindPrimary(host.page.id, APPLICATION);
  host.tab.place(VIEW);
  const reader = pageReaderFor(host.page, undefined, [], APPLICATION);
  const typing = await sendsNoForm(host, whileTyping(host, reader));
  const buttons = await otherButtons(host);
  const hidden = await whileHidden(host, reader);
  const waits = await whileWaiting(host);
  const keys = await holdsKey(host);
  // The page has the debugger's own answers again once the reader let it go.
  const reached = await reaches(host);
  writeFileSync(run.result, JSON.stringify({ typing, buttons, hidden, waits, keys, reached }));
  window.destroy();
}
