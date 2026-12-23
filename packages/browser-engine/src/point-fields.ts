// The fields of a tab's page and of each frame in it, held while the person points, so a point is
// answered without reading the page again.
import type { ElementHandle, Frame, JSHandle, Page } from "playwright-core";
import { type Holding, holding } from "./held-handles.ts";
import { BATCH, withElement } from "./links.ts";
import type { Box } from "./outline.ts";
import {
  answersOnPage,
  boxesOnPage,
  chipsOnPage,
  itemsOnPage,
  looksOnPage,
  radiosOnPage,
  readLooks,
  valuesOnPage,
  wordsOnPage,
} from "./point-looks.ts";
import {
  BLOCK_MOST,
  fieldOnPage,
  holderOnPage,
  type Layout,
  layoutOnPage,
  type Point,
  readHolder,
  readPlace,
  revealOnPage,
  shownOnPage,
} from "./point-page.ts";
import {
  type Candidate,
  candidatesOf,
  type FieldAt,
  fieldsIn,
  type PointedField,
  type Shown,
} from "./pointed.ts";
import type { Snapshot } from "./snapshot.ts";
import { type Kit, kitOnPage } from "./written.ts";

/** The fields one frame shows, and the frames in it, as its own window holds them. */
interface InFrame {
  readonly frame: Frame;
  readonly kit: JSHandle<Kit>;
  readonly layout: JSHandle<Layout>;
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
  /** The places the keys stop at, in the page's order: each field, and no answer of one. */
  readonly stops: readonly number[];
  /** The place of the field a point of the page's window means, or nothing. "gone" once one left. */
  readonly at: (point: Point) => Promise<number | undefined | "gone">;
  /** Whether the page still holds the field at `place`. */
  readonly has: (place: number) => Promise<boolean>;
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

/** An element of a frame, held until it is let go. */
interface HeldElement extends Candidate {
  readonly frame: Frame;
  readonly handle: JSHandle;
}

const same = (all: unknown[]): unknown[] => all;

async function holdElement(tab: Page, one: Candidate, { keep }: Holding): Promise<HeldElement[]> {
  const held = await withElement(tab, one.ref, async (element) => {
    const handle = await keep(element.evaluateHandle((node: unknown) => node));
    return { frame: await element.ownerFrame(), handle };
  });
  if (held.gone || held.value.frame === null) return [];
  return [{ ...one, frame: held.value.frame, handle: held.value.handle }];
}

/** The tools a frame's steps share, and its own elements, which its window then holds. */
interface FrameTools {
  readonly frame: Frame;
  readonly own: readonly HeldElement[];
  readonly kit: JSHandle<Kit>;
  readonly layout: JSHandle<Layout>;
}

/** What the elements of one frame show of what they hold, in one look at all of them. */
async function looksIn(frame: FrameTools, { keep }: Holding): Promise<Shown> {
  const { own, kit, layout } = frame;
  const handles = own.map(({ handle }) => handle);
  const fields = await keep(frame.frame.evaluateHandle(same, handles));
  const words = await keep(kit.evaluateHandle(wordsOnPage));
  const valuesOf = await keep(words.evaluateHandle(valuesOnPage, { kit, layout }));
  const roles = own.map(({ role }) => role);
  const asked = { kit, layout, words, valuesOf, roles };
  const boxes = await keep(fields.evaluateHandle(boxesOnPage, { ...asked, most: BLOCK_MOST }));
  const answers = await keep(fields.evaluateHandle(answersOnPage, asked));
  const firsts = await keep(fields.evaluateHandle(radiosOnPage, asked));
  const items = await keep(fields.evaluateHandle(itemsOnPage, asked));
  const chips = await keep(words.evaluateHandle(chipsOnPage, { kit, layout }));
  const all = { ...asked, boxes, answers, firsts, items, chips };
  const found = readLooks(await fields.evaluate(looksOnPage, all));
  // With some of it kept from the look, none of its fields can be named with no answer in it.
  const { typed, chips: drawn } = found;
  if (found.unread) return { looks: new Map(), radios: new Map(), typed, chips: drawn };
  const refOf = (place: number) => own[place]?.ref ?? "";
  return {
    looks: new Map(found.looks.map((look, place) => [refOf(place), look])),
    radios: new Map(
      found.firsts.flatMap((first, place): [string, string][] =>
        first === -1 ? [] : [[refOf(place), refOf(first)]],
      ),
    ),
    typed,
    chips: drawn,
  };
}

/** The fields of `read`, a read `tab` just gave, with their elements as each frame holds them. */
async function lookAt(tab: Page, read: Snapshot, hold: Holding) {
  const candidates = candidatesOf(read.tree);
  const held = (await inBatches(candidates, (one) => holdElement(tab, one, hold))).flat();
  const frames = await Promise.all(
    tab.frames().map(async (frame): Promise<FrameTools> => {
      const kit = await hold.keep(frame.evaluateHandle(kitOnPage));
      const layout = await hold.keep(kit.evaluateHandle(layoutOnPage));
      return { frame, own: held.filter((each) => each.frame === frame), kit, layout };
    }),
  );
  const shown = await Promise.all(
    frames.filter(({ own }) => own.length > 0).map((frame) => looksIn(frame, hold)),
  );
  const found = fieldsIn(read.tree, read.address, {
    looks: new Map(shown.flatMap(({ looks }) => [...looks])),
    radios: new Map(shown.flatMap(({ radios }) => [...radios])),
    typed: shown.flatMap(({ typed }) => typed),
    chips: shown.flatMap(({ chips }) => chips),
  });
  return { found, frames };
}

/** The fields of `read`, a read `tab` just gave, each by its ref. It holds nothing after. */
export async function fieldsOf(tab: Page, read: Snapshot, over: AbortSignal): Promise<FieldAt[]> {
  const hold = holding(over);
  try {
    return (await lookAt(tab, read, hold)).found;
  } finally {
    void hold.letGo();
  }
}

const isPress = (field: PointedField | undefined) =>
  field?.kind === "button" || field?.kind === "link";

/** The frame with the elements of `found`, each by its place, and the frames in it. */
async function holdFrame(
  { frame, own, kit, layout }: FrameTools,
  found: readonly FieldAt[],
  { keep }: Holding,
): Promise<InFrame> {
  const placeOf = new Map(found.map(({ ref }, place) => [ref, place]));
  const mine = own.flatMap(({ ref, handle }) => {
    const place = placeOf.get(ref);
    return place === undefined ? [] : [{ place, handle }];
  });
  const inside = frame.childFrames();
  const holders = await Promise.all(inside.map((each) => keep(each.frameElement())));
  const places = mine.map(({ place }) => place);
  const handles = mine.map(({ handle }) => handle);
  return {
    frame,
    kit,
    layout,
    fields: await keep(frame.evaluateHandle(same, handles)),
    places,
    presses: places.map((place) => isPress(found[place]?.field)),
    holders: await keep(frame.evaluateHandle(same, holders)),
    inside,
  };
}

/** Holds the fields of `read`, a read `tab` just gave, until they are let go or `over` aborts. */
export async function holdFields(
  tab: Page,
  read: Snapshot,
  over: AbortSignal,
): Promise<HeldFields> {
  const hold = holding(over);
  try {
    return await holdAll(tab, read, hold);
  } catch (cause) {
    void hold.letGo();
    throw cause;
  }
}

async function holdAll(tab: Page, read: Snapshot, hold: Holding): Promise<HeldFields> {
  const { found, frames: tools } = await lookAt(tab, read, hold);
  const inFrames = await Promise.all(tools.map((frame) => holdFrame(frame, found, hold)));
  const frames = new Map(inFrames.map((each) => [each.frame, each]));
  const refs = found.map(({ ref }) => ref);
  // An answer means its question, whose own element then stands for it.
  const meant = found.map(({ ref, within = ref }) => refs.indexOf(within));
  const fields = found.map(({ field }) => field);
  return {
    fields,
    stops: fields.flatMap((field, at) => (fields.indexOf(field) === at ? [at] : [])),
    at: async (point) => {
      const place = await placeAt(frames, tab.mainFrame(), point);
      return place === undefined || place === "gone" ? place : meant[place];
    },
    has: async (place) => (await withShown(frames, place, () => Promise.resolve(true))) ?? false,
    boxOf: async (place) =>
      (await withShown(frames, place, (shown) => shown.boundingBox())) ?? undefined,
    reveal: async (place) => {
      await withShown(frames, place, (shown, { kit }) => shown.evaluate(revealOnPage, kit));
    },
    dots: async () => {
      const dots: unknown = await tab.evaluate(() => Reflect.get(globalThis, "devicePixelRatio"));
      return typeof dots === "number" && dots > 0 ? dots : 1;
    },
    letGo: hold.letGo,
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
