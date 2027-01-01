// What the runs of tab-host.ts on a page's boxes share: a tab with its reader and the boxes drawn on
// it, whose hands it is in, and the steps on it. No box is drawn (page-boxes.ts).
import { writeFileSync } from "node:fs";
import { afterBoxes } from "@applycalm/browser-engine/boxes";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { app, BrowserWindow, type WebContents, webContents } from "electron";
import { catchBoxes, type DrawnBox, type DrawnBoxes } from "./page-boxes.ts";
import { inPage, type Run } from "./tab-press.ts";

const SIZE = { width: 1000, height: 800 };
/** How long a read waits here, where a box that nobody answers holds the page. */
export const SHORT_MS = 3000;
/** How long one case may take, so a box that holds it for ever ends the run by its name. */
const CASE_MS = 25_000;

/** A tab, its reader, the boxes drawn, and who drives it now. */
export interface Tab {
  readonly page: WebContents;
  readonly controls: BrowserTab;
  readonly reader: PageReader;
  readonly boxes: DrawnBoxes;
  readonly run: Run;
  /** Whether the tab is the person's now. */
  person: boolean;
  /** Whether the turn at work has no tools on the tab, as one that tailors a CV. */
  toolless: boolean;
}

/**
 * Lets whatever heard of a box answer it: each command goes to the page's debugger and back, as an
 * answer of Playwright's would, and none of them waits for the page, which the box stops.
 */
export async function othersAnswer(page: WebContents): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await new Promise<void>((wake) => setImmediate(wake));
    if (page.debugger.isAttached()) await page.debugger.sendCommand("Target.getTargetInfo");
  }
}

/** The tab as `actOn` takes it, with a line that holds no form. */
export const acting = (tab: Tab) => ({
  ...tab,
  held: [],
  ends: [],
  letGo: { count: 0, noted: Promise.resolve() },
  ending: [],
  waiting: [],
});

export const titleOf = async (reader: PageReader) => {
  const read = await reader.snapshot();
  return "read" in read ? read.read.title : read.refused;
};
/** What `page` heard of its box. An answered box holds the page a turn more, so it waits for that. */
export async function answerIn(page: WebContents) {
  const heard = await inPage(page, 'document.querySelector("output").textContent');
  await new Promise<void>((free) => afterBoxes(page, free));
  return heard;
}

export const opens = (tab: Tab, query = "") =>
  navigateTab(tab.page, tab.reader, `${tab.run.page}${query}`, { kind: "job-link" });

/**
 * What one read tells the agent: the page's title, or why it gives none, then the words of the
 * page's boxes, and last how many boxes it only hears came, if any.
 */
export async function reads({ reader }: Tab): Promise<readonly (string | number)[]> {
  const read = await reader.snapshot();
  if (!("read" in read)) return [read.refused];
  const { said, unsaid } = read.boxes ?? { said: [], unsaid: 0 };
  return [read.read.title, ...said, ...(unsaid === 0 ? [] : [unsaid])];
}

/** Clicks `button` as a script does, and gives nothing at once, as a box may hold the page. */
export const clicks = (button: string) =>
  `setTimeout(() => document.querySelector("${button}").click())`;

/** A press of the person's in `page`, on nothing, once the app has heard it. */
export async function pressIn(page: WebContents): Promise<void> {
  const heard = new Promise<void>((done) => page.once("before-mouse-event", () => done()));
  const at = { x: 3, y: 3, button: "left", clickCount: 1 } as const;
  page.sendInputEvent({ type: "mouseDown", ...at });
  await heard;
  page.sendInputEvent({ type: "mouseUp", ...at });
}

/** Opens a box with the person's own page, whose tab the agent then gets while it waits. */
export async function boxThenAgent(tab: Tab, page = tab.page): Promise<DrawnBox> {
  tab.person = true;
  await inPage(page, clicks("#clear"));
  const box = await tab.boxes.next();
  tab.person = false;
  return box;
}

/** Opens the page with `query`, which opens a tab of its own, and gives that tab's page once in. */
export async function withChild(tab: Tab, query = "?opens"): Promise<WebContents> {
  const loaded = new Promise<WebContents>((done) => {
    app.once("web-contents-created", (_event, made) =>
      made.once("did-finish-load", () => done(made)),
    );
  });
  await opens(tab, query);
  return loaded;
}

/** Shows the tab `child`, which draws before it takes a press. */
export async function shows(tab: Tab, child: WebContents): Promise<void> {
  tab.controls.show(1);
  // A click lands nowhere in a tab that has drawn nothing since it came on show.
  await inPage(child, "new Promise((drawn) => requestAnimationFrame(() => drawn(null)))");
}

/** `body`, or a failure that names it once its time is up. */
async function inTime<A>(name: string, body: Promise<A>): Promise<A> {
  const { promise: late, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error(`${name} did not end`)), CASE_MS);
  try {
    return await Promise.race([body, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs `body` on a tab of its own, which goes with its window. */
async function inTab<A>(run: Run, boxes: DrawnBoxes, body: (tab: Tab) => Promise<A>): Promise<A> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const controls = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => tab.person,
    agentHas: () => !tab.person && !tab.toolless,
    noMoreBoxes: () => "No more of these",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  controls.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(controls.page, SHORT_MS);
  const who = { person: false, toolless: false };
  const tab: Tab = { page: controls.page, controls, reader, boxes, run, ...who };
  try {
    return await inTime(body.name, body(tab));
  } finally {
    await reader.close();
    for (const one of webContents.getAllWebContents())
      if (one !== window.webContents && one !== controls.page) one.close();
    window.destroy();
  }
}

/** Writes what each of `cases` saw on a tab of its own, or how it failed, by its name. */
export async function casesOfTab(
  run: Run,
  cases: Readonly<Record<string, (tab: Tab) => Promise<unknown>>>,
): Promise<void> {
  const boxes = catchBoxes();
  // Each tab goes with its window, and Electron would quit with the first.
  app.on("window-all-closed", () => undefined);
  const seen: Record<string, unknown> = {};
  for (const [name, body] of Object.entries(cases))
    seen[name] = await inTab(run, boxes, body).catch((cause: unknown) => {
      boxes.clear();
      return { failed: String(cause) };
    });
  writeFileSync(run.result, JSON.stringify({ ...seen, left: boxes.drawn.length }));
}
