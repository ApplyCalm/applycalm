// What the runs of tab-host.ts that press a form's step buttons share: a tab on an employer's own
// form, the presses in it, and the forms its line holds (tab-steps.ts, tab-holds.ts).
import { writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { actTab, type ActScope } from "@applycalm/browser-engine/act";
import { noteSocket, personActs } from "@applycalm/browser-engine/agent-press";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { dropForms, type FormEnd, type HeldForm } from "@applycalm/browser-engine/held";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab, type TabOptions } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow, type WebContents } from "electron";

const SIZE = { width: 1000, height: 1200 };

export interface Run {
  readonly page: string;
  readonly result: string;
}

/** The tab, the reader on it, the forms its line held since the last look, and the run. */
export interface Tab {
  readonly page: WebContents;
  /** The person's own controls of the tab. */
  readonly controls: BrowserTab;
  readonly reader: PageReader;
  readonly held: HeldForm[];
  /** How the forms on its line ended, in turn. */
  readonly ends: FormEnd[];
  /** The forms the person's own press let go, each of which leaves once `noted` settles. */
  readonly letGo: { count: number; noted: Promise<void> };
  /** What waits for the next line to end. */
  readonly ending: (() => void)[];
  /** What waits for the next form the tab holds. */
  readonly waiting: (() => void)[];
  readonly run: Run;
}

export interface Named {
  readonly kind: "click" | "check" | "type";
  readonly name: string;
  /** What a check asks for, which is on when it says nothing. */
  readonly checked?: boolean;
}

/** The ref of the element with this role and name in a new read, or "" when it shows none. */
export async function refOf(reader: PageReader, role: string, name: string): Promise<string> {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  return found.find(([, seen]) => seen.role === role && seen.name === name)?.[0] ?? "";
}

/** Takes the act `asked` gives for the element named `name`, on a read of its own. */
export async function takeOn(
  { reader, run }: Tab,
  name: string,
  asked: (ref: string) => Act,
  more: Partial<ActScope> = {},
) {
  const read = await reader.snapshot();
  const found = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = found.find(([, seen]) => seen.name === name)?.[0] ?? "";
  const ended = new AbortController().signal;
  const scope = { folder: dirname(run.result), confirmedSites: [run.page], ended, ...more };
  return actTab(reader, scope, asked(ref));
}

export const actOn = (
  tab: Tab,
  { kind, name, checked = true }: Named,
  more: Partial<ActScope> = {},
) =>
  takeOn(
    tab,
    name,
    (ref) =>
      kind === "check"
        ? { kind, ref, checked }
        : kind === "type"
          ? { kind, ref, text: "Mira Haddad" }
          : { kind, ref },
    more,
  );

/** A page, or a frame of one, that runs a script of a test. */
export type Runs = Pick<WebContents, "executeJavaScript">;
export const inPage = async (page: Runs, script: string): Promise<unknown> =>
  page.executeJavaScript(script);
export const pressedIn = (page: WebContents) => inPage(page, "window.pressed.splice(0)");
export const sitesOf = ({ held }: Tab) => held.splice(0).map(({ site }) => site);

export const HOUR_MS = 60 * 60_000;

/** Presses `name`, whose page sends, and drops what is held. */
export async function pressHeld(tab: Tab, name: string) {
  const answer = await actOn(tab, { kind: "click", name });
  const sites = sitesOf(tab);
  dropForms();
  personActs(tab.page);
  return { answer, sites };
}

/** Opens a socket of the page's own in the instant before the next press on it, once all is read. */
export async function talksAtPress({ page, reader }: Tab): Promise<void> {
  await reader.snapshot();
  const view: unknown = await reader.inRead(async (tab) => tab);
  const on: unknown =
    typeof view === "object" && view !== null ? Reflect.get(view, "on") : undefined;
  if (typeof on !== "function") throw new Error("The page was not read");
  // Playwright's page tells of each listener added to it, and a press adds this one first of all.
  let opens = true;
  const added = (name: unknown) => {
    if (opens && name === "filechooser") noteSocket(page, "wss://orchard-lane.example/live");
    opens &&= name !== "filechooser";
  };
  Reflect.apply(on, view, ["newListener", added]);
}

/** A form its page sends itself, held so the page stays. */
export async function stays(tab: Tab, name: string) {
  const held = await pressHeld(tab, name);
  return { ...held, stays: tab.page.getURL() === tab.run.page };
}

// Where a page shows its own Submit.
const SUBMIT_AT =
  '(() => { const { x, y } = [...document.querySelectorAll("button")].find((one) => one.textContent === "Submit application").getBoundingClientRect(); return [Math.round(x) + 5, Math.round(y) + 5]; })()';

/** The person's own click on the Submit of `page`. */
export async function personSubmits(page: WebContents): Promise<void> {
  // Electron asks a page nothing while a load of it waits, but its own frame answers.
  const at: unknown = await page.mainFrame.executeJavaScript(SUBMIT_AT);
  const [x, y] = Array.isArray(at) ? at.map(Number) : [];
  if (x === undefined || y === undefined) throw new Error("The page shows no Submit");
  const click = { x, y, button: "left", clickCount: 1 } as const;
  page.sendInputEvent({ type: "mouseDown", ...click });
  page.sendInputEvent({ type: "mouseUp", ...click });
}

// Gives a page its service worker, and sends through it.
export const WORKS =
  'new Promise((done) => { navigator.serviceWorker.addEventListener("controllerchange", () => done(true)); void navigator.serviceWorker.register("/steps-worker.js"); })';
export const SENDS_BY_WORKER =
  'fetch("/applications?by=worker", { method: "POST" }).then(() => "sent", () => "stopped")';

/** Has a script of `page` open `address` in a tab, as `how` says. */
export async function openFrom(page: WebContents, address = "", how = ""): Promise<WebContents> {
  const opened = new Promise<WebContents>((done) => {
    app.once("web-contents-created", (_event, made) =>
      made.once("did-finish-load", () => done(made)),
    );
  });
  await inPage(page, `open(${JSON.stringify(address)}, "", ${JSON.stringify(how)}); null`);
  return opened;
}

/** Opens `address` in a tab that no script of `tab` can reach. */
export const openApart = (tab: Tab, address: string) => openFrom(tab.page, address, "noopener");

/**
 * Runs `body` on the run's page in a tab of its own, and writes what it saw. `more` says who hears
 * how each form the person sends ended, which keys the app takes, which are its menu's alone, and what
 * the pane is told.
 */
export async function pressesOf(
  run: Run,
  body: (tab: Tab) => Promise<unknown>,
  more: Pick<TabOptions, "sends" | "takesKey" | "menuOnly"> &
    Partial<Pick<TabOptions, "onState">> = {},
): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const held: HeldForm[] = [];
  const ends: FormEnd[] = [];
  const letGo = { count: 0, noted: Promise.resolve() };
  const ending: (() => void)[] = [];
  const waiting: (() => void)[] = [];
  const controls = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    ...more,
    forms: {
      takes: () => true,
      held: (form) => {
        held.push(form);
        for (const each of waiting.splice(0)) each();
      },
      letGo: () => {
        letGo.count += 1;
        return letGo.noted;
      },
      ended: (_form, end) => {
        ends.push(end);
        for (const each of ending.splice(0)) each();
      },
    },
  });
  const { page } = controls;
  controls.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  try {
    await navigateTab(page, reader, run.page, { kind: "job-link" });
    writeFileSync(
      run.result,
      JSON.stringify(
        await body({ page, controls, reader, held, ends, letGo, ending, waiting, run }),
      ),
    );
  } finally {
    await reader.close();
    window.destroy();
  }
}
