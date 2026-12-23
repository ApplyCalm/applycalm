// A hidden tab whose person points at its page, for the runs of tab-host.ts that ask one thing of
// the pointing at a time: what it says, what the page holds for it, and what is drawn.
import { pointAt, type FieldPointer, type PointedField } from "@applycalm/browser-engine/point";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { type BrowserTab, openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, nativeImage, type WebContents } from "electron";
import { Schema } from "effect";

const SIZE = { width: 900, height: 1300 };
const VIEW = { x: 120, y: 60, width: 640, height: 1200 };
export const COLOUR = { r: 200, g: 66, b: 0 };

const Spot = Schema.Struct({ x: Schema.Number, y: Schema.Number });
export type Spot = typeof Spot.Type;
const readSpot = Schema.decodeUnknownSync(Spot);

/** What a pointing says, in order. */
export type Said =
  | { readonly kind: "over"; readonly field?: PointedField }
  | { readonly kind: "picked"; readonly field: PointedField }
  | { readonly kind: "unread" };

export interface PointedTab {
  readonly page: WebContents;
  readonly tab: BrowserTab;
  readonly reader: PageReader;
  readonly close: () => void;
}

/** Opens `address` in a hidden window of its own. */
export async function pointedTab(address: string, limit?: number): Promise<PointedTab> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const tab = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => true,
    agentHas: () => false,
    noMoreBoxes: () => "",
    forms: { takes: () => false, held: () => undefined, ended: () => undefined },
  });
  tab.place(VIEW);
  await tab.open(new URL(address));
  const { page } = tab;
  return { page, tab, reader: pageReaderFor(page, limit), close: () => window.destroy() };
}

export const inPage = (page: WebContents, code: string): Promise<unknown> =>
  page.mainFrame.executeJavaScript(code);

/** The middle of the element `id` in the page's window. */
export const middleOf = async (page: WebContents, id: string): Promise<Spot> =>
  readSpot(
    await inPage(
      page,
      `(() => { const b = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`,
    ),
  );

/** Points at `page` as `reader` reads it, and hears what the pointing says. */
export function pointedOn(page: WebContents, reader: Pick<PageReader, "aside">) {
  const said: Said[] = [];
  let hear = Promise.withResolvers<undefined>();
  const tell = (one: Said) => {
    said.push(one);
    hear.resolve(undefined);
  };
  const pointer = pointAt(page, reader, {
    colour: COLOUR,
    onOver: (field) => tell(field === undefined ? { kind: "over" } : { kind: "over", field }),
    onPick: (field) => tell({ kind: "picked", field }),
    onUnread: () => tell({ kind: "unread" }),
  });
  /** The next thing it says once `act` ran. */
  const next = async (act: (on: FieldPointer) => void): Promise<Said | undefined> => {
    const from = said.length;
    hear = Promise.withResolvers();
    act(pointer);
    await hear.promise;
    return said[from];
  };
  return { pointer, said, next };
}

const readShot = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.String }));

/** How many dots of `png` have the outline's own colour, which the pages never use. */
export function outlinedIn(png: string): number {
  const dots = nativeImage.createFromBuffer(Buffer.from(png, "base64")).toBitmap();
  let found = 0;
  // A bitmap holds each dot as blue, green, red and alpha.
  for (let at = 0; at < dots.length; at += 4)
    if (dots[at] === COLOUR.b && dots[at + 1] === COLOUR.g && dots[at + 2] === COLOUR.r) found += 1;
  return found;
}

export const outlined = async (page: WebContents): Promise<number> =>
  outlinedIn(readShot(await page.debugger.sendCommand("Page.captureScreenshot")).data);
