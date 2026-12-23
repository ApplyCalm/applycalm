// The fields of a tab's page and of each frame in it, held while the person points, so a point is
// answered without reading the page again.
import type { ElementHandle, Frame, JSHandle, Page } from "playwright-core";
import { elementsOf } from "./elements.ts";
import { BATCH, withElement } from "./links.ts";
import { besideButton, opensList } from "./opens-list.ts";
import type { Box } from "./outline.ts";
import {
  BLOCK_MOST,
  fieldOnPage,
  holderOnPage,
  layoutOnPage,
  type Point,
  readHolder,
  readPlace,
  revealOnPage,
  shownOnPage,
} from "./point-page.ts";
import { type FieldAt, fieldsIn, type PointedField } from "./pointed.ts";
import type { Snapshot } from "./snapshot.ts";
import { type Kit, kitOnPage } from "./written.ts";

/** The fields one frame shows, and the frames in it, as its own window holds them. */
interface InFrame {
  readonly frame: Frame;
  readonly kit: JSHandle<Kit>;
  readonly layout: JSHandle<ReturnType<typeof layoutOnPage>>;
  readonly fields: JSHandle<unknown[]>;
  /** The place of each among the page's fields. */
  readonly places: readonly number[];
  readonly presses: readonly boolean[];
  readonly holders: JSHandle<unknown[]>;
  readonly inside: readonly Frame[];
}

/** The fields of a page as it was read, in the order it shows them. */
export interface HeldFields {
  readonly fields: readonly PointedField[];
  /** The place of the field a point of the page's window means, or nothing. "gone" once one left. */
  readonly at: (point: Point) => Promise<number | undefined | "gone">;
  /** Where the field at `place` stands in the page's window, or nothing when it does not show. */
  readonly boxOf: (place: number) => Promise<Box | undefined>;
  readonly reveal: (place: number) => Promise<void>;
  /** How many of the display's dots one pixel of the page takes. */
  readonly dots: () => Promise<number>;
  readonly letGo: () => Promise<void>;
}

/** What `job` gives for each of `all`, `BATCH` at a time. */
async function inBatches<A, B>(all: readonly A[], job: (one: A) => Promise<B>): Promise<B[]> {
  const done: B[] = [];
  for (let start = 0; start < all.length; start += BATCH)
    done.push(...(await Promise.all(all.slice(start, start + BATCH).map(job))));
  return done;
}

/** The fields of `read`, a read `tab` just gave, each by its ref. */
export async function fieldsOf(tab: Page, read: Snapshot): Promise<FieldAt[]> {
  const seen = elementsOf(read.tree);
  const buttons = [...seen].flatMap(([ref, { role }]) => (role === "button" ? [ref] : []));
  const beside = new Map<string, string>();
  const asks = await inBatches(buttons, async (ref) => {
    const opens = await withElement(tab, ref, (element) => opensList(element, "button"));
    return !opens.gone && opens.value ? [ref] : [];
  });
  for (const ref of asks.flat()) {
    const words = await besideButton(tab, seen, ref);
    if (words !== undefined) beside.set(ref, words);
  }
  return fieldsIn(read.tree, read.address, beside);
}

const same = (all: unknown[]): unknown[] => all;
const isPress = (field: PointedField | undefined) =>
  field?.kind === "button" || field?.kind === "link";

/** An element of a frame, held until it is let go. */
interface HeldElement {
  readonly place: number;
  readonly frame: Frame;
  readonly handle: JSHandle;
}

async function holdElement(tab: Page, ref: string, place: number): Promise<HeldElement[]> {
  const held = await withElement(tab, ref, async (element) => {
    const frame = await element.ownerFrame();
    return { frame, handle: await element.evaluateHandle((node: unknown) => node) };
  });
  if (held.gone || held.value.frame === null) return [];
  return [{ place, frame: held.value.frame, handle: held.value.handle }];
}

async function holdFrame(
  frame: Frame,
  all: readonly PointedField[],
  held: readonly HeldElement[],
): Promise<InFrame> {
  const kit = await frame.evaluateHandle(kitOnPage);
  const layout = await kit.evaluateHandle(layoutOnPage);
  const own = held.filter((each) => each.frame === frame);
  const inside = frame.childFrames();
  const holders = await Promise.all(inside.map((each) => each.frameElement()));
  const places = own.map(({ place }) => place);
  const handles = own.map(({ handle }) => handle);
  return {
    frame,
    kit,
    layout,
    fields: await frame.evaluateHandle(same, handles),
    places,
    presses: places.map((place) => isPress(all[place])),
    holders: await frame.evaluateHandle(same, holders),
    inside,
  };
}

/** Holds the fields of `read`, a read `tab` just gave, until they are let go. */
export async function holdFields(tab: Page, read: Snapshot): Promise<HeldFields> {
  const found = await fieldsOf(tab, read);
  const fields = found.map(({ field }) => field);
  const refs = found.map(({ ref }, place) => ({ ref, place }));
  const held = (await inBatches(refs, ({ ref, place }) => holdElement(tab, ref, place))).flat();
  const inFrames = await Promise.all(tab.frames().map((frame) => holdFrame(frame, fields, held)));
  const frames = new Map(inFrames.map((each) => [each.frame, each]));
  return {
    fields,
    at: (point) => placeAt(frames, tab.mainFrame(), point),
    boxOf: async (place) =>
      (await withShown(frames, place, (shown) => shown.boundingBox())) ?? undefined,
    reveal: async (place) => {
      await withShown(frames, place, (shown, { kit }) => shown.evaluate(revealOnPage, kit));
    },
    dots: async () => {
      const dots: unknown = await tab.evaluate(() => Reflect.get(globalThis, "devicePixelRatio"));
      return typeof dots === "number" && dots > 0 ? dots : 1;
    },
    letGo: async () => {
      const tools = inFrames.flatMap((each) => [each.kit, each.layout, each.fields, each.holders]);
      const all = [...tools, ...held.map(({ handle }) => handle)];
      // A frame that left took what it held with it, so one that cannot be let go is gone.
      await Promise.allSettled(all.map((each) => each.dispose()));
    },
  };
}

async function placeAt(
  frames: ReadonlyMap<Frame, InFrame>,
  frame: Frame,
  at: Point,
): Promise<number | undefined | "gone"> {
  const here = frames.get(frame);
  if (here === undefined) return "gone";
  const { kit, layout, holders, inside, fields, presses, places } = here;
  const through = readHolder(await holders.evaluate(holderOnPage, { kit, layout, at }));
  const next = through === null ? undefined : inside[through.holder];
  if (through !== null && next !== undefined)
    return placeAt(frames, next, { x: through.x, y: through.y });
  const asked = { kit, layout, presses, at, most: BLOCK_MOST };
  const place = readPlace(await fields.evaluate(fieldOnPage, asked));
  return place === -2 ? "gone" : places[place];
}

/** Uses the element that shows the field at `place`, unless the page holds it no more. */
async function withShown<A>(
  frames: ReadonlyMap<Frame, InFrame>,
  place: number,
  use: (shown: ElementHandle, frame: InFrame) => Promise<A>,
): Promise<A | undefined> {
  const holder = [...frames.values()].find(({ places }) => places.includes(place));
  if (holder === undefined) return undefined;
  const { fields, kit, layout, places } = holder;
  const own = { kit, layout, place: places.indexOf(place) };
  const handle = await fields.evaluateHandle(shownOnPage, own);
  try {
    const shown = handle.asElement();
    return shown === null ? undefined : await use(shown, holder);
  } finally {
    await handle.dispose();
  }
}
