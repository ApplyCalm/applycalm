// What tab-host.ts runs for tab-scheme.e2e.ts, and what tab-look.ts shares: the app's tab in a
// dark app, in a window that never shows. It asks each page itself which colour scheme it was told to prefer, before the agent reads
// the page, while it reads and after. No debugger of the test's is on a tab, since the scheme
// is the debugger's to set. The run keeps what each tab's own debugger is sent, and changes none.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { Schema } from "effect";
import {
  BrowserWindow,
  nativeImage,
  nativeTheme,
  webContents,
  type WebContents,
  type WebFrameMain,
} from "electron";

export const SIZE = { width: 1000, height: 800 };
// Near black under the tab, as a dark app's window is.
export const HIDDEN = {
  show: false,
  ...SIZE,
  backgroundColor: "#101010",
  webPreferences: { backgroundThrottling: false },
};
export const NO_LINE = { takes: () => false, held: () => undefined, ended: () => undefined };

export interface Run {
  /** The page the tab opens. */
  readonly page: string;
  /** The file the run writes what it saw to. */
  readonly result: string;
}

export const DARK = 'matchMedia("(prefers-color-scheme: dark)")';
// A field of the form in the frame from another site.
export const FRAME_FIELD = "First name";

/** Whether the page is told to prefer the dark scheme, as its own style sheet would read it. */
export const prefersDark = (page: WebContents | WebFrameMain): Promise<unknown> =>
  page.executeJavaScript(`${DARK}.matches`);

/** Makes the page keep each change of the scheme it is told, so a short one is not missed. */
export const keepChanges = (page: WebContents | WebFrameMain): Promise<unknown> =>
  page.executeJavaScript(
    `globalThis.told = []; ${DARK}.addEventListener("change", (event) => told.push(event.matches)); true`,
  );

const readShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

/**
 * The page's pixel near its corner, as blue, green, red and alpha. A window that never shows
 * has no surface to capture, so the page's own debugger takes the picture, and lets go of it.
 */
async function cornerPixel(page: WebContents): Promise<number[]> {
  page.debugger.attach("1.3");
  const shot = readShot(
    await page.debugger.sendCommand("Page.captureScreenshot", {
      format: "png",
      clip: { x: 2, y: 2, width: 4, height: 4, scale: 1 },
    }),
  );
  page.debugger.detach();
  const picture = nativeImage.createFromBuffer(Buffer.from(shot.data, "base64"));
  return [...picture.toBitmap().subarray(0, 4)];
}

/** The page's frame from another site, where the employer's page shows the form. */
export function formFrame(page: WebContents): WebFrameMain {
  const frame = page.mainFrame.frames.find((inner) => inner.url.includes("/greenhouse"));
  if (frame === undefined) throw new Error("The page has no frame of the form's site");
  return frame;
}

/** The tab a page of `first` opens for itself, once its page has loaded. */
export async function openChild(first: WebContents): Promise<WebContents> {
  // The tabs of windows that are gone stay in this list for a while.
  const before = new Set(webContents.getAllWebContents());
  await first.executeJavaScript("window.open(location.href) !== null", true);
  const child = webContents.getAllWebContents().find((page) => !before.has(page));
  if (child === undefined) throw new Error("The page opened no tab");
  // The new tab may not have started on its page yet, and a page that comes later wipes a watch.
  const settled = async (): Promise<void> => {
    if (!child.isLoading() && child.getURL() === first.getURL()) return;
    await once(child, "did-stop-loading");
    return settled();
  };
  await settled();
  return child;
}

export interface Sent {
  /** Whether the command went to a session under the tab's own, as a frame from another site has. */
  readonly inner: boolean;
  readonly params: unknown;
  /** Whether the tab has answered the command, or failed it. */
  answered: boolean;
}

export const MEDIA = "Emulation.setEmulatedMedia";

/** Keeps each media command the tab's debugger is sent from here on, and passes each one on. */
export function keepMedia(page: WebContents): Sent[] {
  const sent: Sent[] = [];
  const send = page.debugger.sendCommand.bind(page.debugger);
  page.debugger.sendCommand = (method: string, params?: unknown, session?: string) => {
    const answer = send(method, params, session);
    if (method !== MEDIA) return answer;
    const one = { inner: session !== undefined, params, answered: false };
    sent.push(one);
    const mark = (): void => {
      one.answered = true;
    };
    void answer.then(mark, mark);
    return answer;
  };
  return sent;
}

const readMedia = Schema.decodeUnknownSync(
  Schema.Struct({
    features: Schema.Array(Schema.Struct({ name: Schema.String, value: Schema.Unknown })),
  }),
);

/** Each different list of feature names among the commands `sent` to a tab's own session. */
export function namesIn(sent: readonly Sent[]): string[] {
  const lists = sent
    .filter((one) => !one.inner)
    .map((one) =>
      readMedia(one.params)
        .features.map((feature) => feature.name)
        .join(" "),
    );
  return [...new Set(lists)];
}

/**
 * The colour schemes among the commands `sent` to a tab's own session or under it, in the order
 * sent, each repeat of the one before it left out.
 */
export function schemesIn(sent: readonly Sent[], inner: boolean): unknown[] {
  const values = sent
    .filter((one) => one.inner === inner)
    .flatMap((one) => readMedia(one.params).features)
    .filter((feature) => feature.name === "prefers-color-scheme")
    .map((feature) => feature.value);
  return values.filter((value, at) => at === 0 || value !== values[at - 1]);
}

export async function schemeOfTab({ page, result }: Run): Promise<void> {
  // The app gives Electron its own appearance as the theme (main.ts).
  nativeTheme.themeSource = "dark";
  const window = new BrowserWindow(HIDDEN);
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  tab.place({ x: 0, y: 0, ...SIZE });
  await tab.page.loadURL(page);
  const base = await cornerPixel(tab.page);
  const child = await openChild(tab.page);
  const pages = [tab.page, formFrame(tab.page), child];
  const told = () => Promise.all(pages.map(prefersDark));
  const before = await told();
  await Promise.all(pages.map(keepChanges));
  const [toFirst, toChild] = [keepMedia(tab.page), keepMedia(child)];
  const reader = pageReaderFor(tab.page);
  const read = await reader.snapshot();
  const reached = "read" in read && read.read.tree.includes(FRAME_FIELD);
  const held = [tab.page, child].map((one) => one.debugger.isAttached());
  const whileRead = await told();
  await reader.close();
  const after = await told();
  const changes = await Promise.all(pages.map((one) => one.executeJavaScript("told")));
  // What Playwright's scheme reached each of the three as: the page, its frame, the opened tab.
  const sent = [schemesIn(toFirst, false), schemesIn(toFirst, true), schemesIn(toChild, false)];
  const seen = { before, whileRead, after, changes, base, reached, held, sent };
  writeFileSync(result, `${JSON.stringify(seen)}\n`);
}
