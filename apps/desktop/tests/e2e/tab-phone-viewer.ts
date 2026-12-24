// What the runs of the phone's stream of pictures share (ARCHITECTURE §8): a viewer that takes the
// pictures one by one, and a page that shows a number in black and white boxes, so a picture says
// when it was made.
import {
  type TabPicture,
  type Viewer,
  type Watching,
  watchTab,
} from "@applycalm/browser-engine/pictures";
import { nativeImage, type WebContents } from "electron";
import { DRAWN, type Point } from "./tab-phone.ts";
import { inPage, type Runs } from "./tab-press.ts";

/** The number the page showed just before a picture was made. */
export type Numbered = TabPicture<number>;

// A box of 20 pixels for each bit of the number, black for a one, which no screen's colours change.
const BITS = 12;
const BOX = 20;
const PAINTS =
  '[...swatch.children].forEach((one, bit) => (one.style.background = (number >> bit) & 1 ? "black" : "white"));';
/** Puts the boxes on the page, at number 0. */
const SWATCH = `{ const swatch = document.createElement("div"); swatch.style.cssText = "position:fixed;top:0;left:0;display:flex;z-index:99999"; for (let bit = 0; bit < ${BITS}; bit += 1) { const one = document.createElement("div"); one.style.cssText = "width:${BOX}px;height:${BOX}px"; swatch.append(one); } document.documentElement.append(swatch); window.shows = (number) => { window.number = number; ${PAINTS} }; shows(0); } null`;
/**
 * Counts on after every drawing until `moving` is false, so the page mostly has a number that it has
 * yet to draw.
 */
const MOVES =
  "window.moving = true; { const next = () => { if (!moving) return; shows(number + 1); requestAnimationFrame(() => setTimeout(next)); }; next(); } null";

/** Ends after a second by the page's own clock, in which a page that rests gives no picture. */
export const SECOND = "new Promise((done) => setTimeout(() => done(true), 1000))";

export const numbers = (page: Runs) => inPage(page, SWATCH);
export const moves = (page: Runs) => inPage(page, MOVES);
/** Stops a page that moves, and gives the number it stays at. */
export const rests = async (page: WebContents) =>
  Number(await inPage(page, "window.moving = false; number"));
/** Shows `number`, and ends once the page drew it. */
export async function shows(page: WebContents, number: number): Promise<void> {
  await inPage(page, `shows(${number}); ${DRAWN}`);
}

/** Ends once a page or a frame was painted. One that never was is not waited for (drawings.ts). */
export const PAINTED =
  'new Promise((done) => new PerformanceObserver(() => done(true)).observe({ type: "paint", buffered: true }))';

/** The number a picture shows. */
export function numberIn({ jpeg, width }: Pick<Numbered, "jpeg" | "width">): number {
  const image = nativeImage.createFromBuffer(Buffer.from(jpeg));
  const scale = image.getSize().width / width;
  const middleOf = (box: number) => Math.round((box + 0.5) * BOX * scale);
  let number = 0;
  for (let bit = 0; bit < BITS; bit += 1) {
    const at = { x: middleOf(bit), y: middleOf(0), width: 1, height: 1 };
    const [blue = 0] = image.crop(at).toBitmap();
    if (blue < 128) number += 2 ** bit;
  }
  return number;
}

type Colour = readonly [red: number, green: number, blue: number];
/** How far a colour may be off on a picture, which the screen and the JPEG both change a little. */
const NEAR = 70;

/** The middle of the first and the last of `all`, which are in their order. */
const middle = (all: readonly number[]) => ((all.at(0) ?? 0) + (all.at(-1) ?? 0) + 1) / 2;

/**
 * The middle of what a picture shows in `colour`, found on the picture alone, in the size it says it
 * has.
 */
export function seenOn(picture: Omit<TabPicture<unknown>, "mark">, colour: Colour): Point {
  const image = nativeImage.createFromBuffer(Buffer.from(picture.jpeg));
  const { width, height } = image.getSize();
  const pixels = image.toBitmap();
  const [xs, ys]: [number[], number[]] = [[], []];
  for (let at = 0; at < width * height; at += 1) {
    const [blue = 0, green = 0, red = 0] = pixels.subarray(at * 4, at * 4 + 3);
    const off = [red - colour[0], green - colour[1], blue - colour[2]];
    if (off.some((by) => Math.abs(by) > NEAR)) continue;
    xs.push(at % width);
    ys.push(Math.floor(at / width));
  }
  const x = middle(xs.toSorted((one, other) => one - other));
  return {
    x: Math.round((x / width) * picture.width),
    y: Math.round((middle(ys) / height) * picture.height),
  };
}

const numberOf = async (page: Runs) => Number(await inPage(page, "window.number"));

/** The number the page shows now, or nothing while it cannot say, as when it moves on. */
export async function markOf(page: WebContents): Promise<number | undefined> {
  if (page.isDestroyed() || page.isCrashed()) return undefined;
  const [seen] = await Promise.allSettled([inPage(page, "window.number")]);
  return seen.status === "fulfilled" && typeof seen.value === "number" ? seen.value : undefined;
}

export interface Watcher<Mark = number> {
  readonly viewer: Viewer;
  /** Every picture so far. */
  readonly pictures: TabPicture<Mark>[];
  /** Ends once another picture came. */
  readonly news: () => Promise<void>;
  /** The next picture that was not taken yet, once it comes. */
  readonly next: () => Promise<TabPicture<Mark>>;
  readonly ends: () => number;
}

/**
 * Watches the tab of `page` with `mark`, and says of each picture that it arrived at once only when
 * `quick`.
 */
export function watchesWith<Mark>(
  page: WebContents,
  quick: boolean,
  mark: Watching<Mark>["mark"],
): Watcher<Mark> {
  const pictures: TabPicture<Mark>[] = [];
  let taken = 0;
  let ends = 0;
  let wakes = Promise.withResolvers<void>();
  const viewer = watchTab(page, {
    mark,
    picture: (picture) => {
      pictures.push(picture);
      wakes.resolve();
      wakes = Promise.withResolvers();
      if (quick) viewer.seen(picture.number);
    },
    ended: () => (ends += 1),
  });
  const news = () => wakes.promise;
  const next = async (): Promise<TabPicture<Mark>> => {
    const picture = pictures[taken];
    if (picture === undefined) {
      await news();
      return next();
    }
    taken += 1;
    return picture;
  };
  return { viewer, pictures, news, next, ends: () => ends };
}

/** Watches with the numbers of the page, or of `frame` when they are not the page's own. */
export const watches = (page: WebContents, quick: boolean, frame?: Runs): Watcher =>
  watchesWith(page, quick, frame === undefined ? markOf : () => numberOf(frame));

/** Takes `count` pictures of a page that moves, and gives how many show what it was before its mark. */
export async function takes(watcher: Watcher, count: number): Promise<number> {
  let old = 0;
  for (let left = count; left > 0; left -= 1) {
    const picture = await watcher.next();
    if (numberIn(picture) < picture.mark) old += 1;
  }
  return old;
}

/** Ends once the last picture shows `number`, and gives its place among them. */
export async function until(watcher: Watcher, number: number): Promise<number> {
  const last = watcher.pictures.at(-1);
  if (last !== undefined && numberIn(last) === number) return last.number;
  await watcher.news();
  return until(watcher, number);
}
