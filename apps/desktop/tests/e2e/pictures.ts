// Keeps the pictures the measured pass takes, and compares each with the one the owner approved
// in docs/design/approved/. The app's own page decodes both, so no image package is needed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { reviewPage, type Taken } from "./review-page.ts";

const docs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "docs");
const folder = join(docs, "design", "approved");

/** Where the approved picture of a name lies, if there is one. */
export const approvedFile = (name: string): string => join(folder, `${name}.webp`);

/** The approved picture of a name such as `workspace/kestrel-en-light-usual`. */
export function approvedPicture(name: string): Buffer {
  const file = approvedFile(name);
  if (!existsSync(file)) throw new Error(`No approved picture ${file}`);
  return readFileSync(file);
}

interface Pictures {
  readonly taken: string;
  readonly approved: string;
}

/**
 * Runs in the page: how many pixels differ, and the box around them, or undefined. A channel
 * within 2 levels of 255 counts as the same: the antialiased end of a border came out 1 or 2
 * levels apart in one run of four, and no change a person can see is that small.
 */
async function compareInPage({ taken, approved }: Pictures): Promise<string | undefined> {
  const NOISE = 2;
  const options = { colorSpaceConversion: "none", premultiplyAlpha: "none" } as const;
  const decode = async (base64: string) => {
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const bitmap = await createImageBitmap(new Blob([bytes]), options);
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context === null) throw new Error("The page gave no 2D canvas");
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  };
  const [a, b] = await Promise.all([decode(taken), decode(approved)]);
  if (a.width !== b.width || a.height !== b.height)
    return `The size is ${a.width} by ${a.height}, not ${b.width} by ${b.height}`;
  const a32 = new Uint32Array(a.data.buffer, a.data.byteOffset, a.data.byteLength / 4);
  const b32 = new Uint32Array(b.data.buffer, b.data.byteOffset, b.data.byteLength / 4);
  const aData = a.data;
  const bData = b.data;
  const width = a.width;
  let count = 0;
  let top = a.height;
  let start = width;
  let bottom = -1;
  let end = -1;
  for (let pixel = 0; pixel < a32.length; pixel++) {
    if (a32[pixel] === b32[pixel]) continue;
    const index = pixel * 4;
    if (
      Math.abs((aData[index] ?? 0) - (bData[index] ?? 0)) <= NOISE &&
      Math.abs((aData[index + 1] ?? 0) - (bData[index + 1] ?? 0)) <= NOISE &&
      Math.abs((aData[index + 2] ?? 0) - (bData[index + 2] ?? 0)) <= NOISE &&
      Math.abs((aData[index + 3] ?? 0) - (bData[index + 3] ?? 0)) <= NOISE
    )
      continue;
    count += 1;
    const x = pixel % width;
    const y = (pixel - x) / width;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
    if (x < start) start = x;
    if (x > end) end = x;
  }
  if (count === 0) return undefined;
  return `${count} pixels differ, from (${start}, ${top}) to (${end}, ${bottom})`;
}

/** What changed between a picture taken now and the approved one, or undefined when nothing did. */
export async function pictureChange(
  page: Page,
  taken: Buffer,
  approvedOne: Buffer,
): Promise<string | undefined> {
  const pictures = { taken: taken.toString("base64"), approved: approvedOne.toString("base64") };
  return page.evaluate(compareInPage, pictures);
}

/** How a picture the pass took differs from the approved one of `name`, or that none is approved. */
export async function approvalFault(
  page: Page,
  taken: Buffer,
  name: string,
): Promise<string | undefined> {
  if (!existsSync(approvedFile(name))) return "no approved picture yet";
  const change = await pictureChange(page, taken, approvedPicture(name));
  return change === undefined ? undefined : `not the approved picture: ${change}`;
}

/**
 * Holds the page still for its picture: every animation at its first frame, and no scrollbar,
 * which macOS shows for a moment after a scroll in some runs and not others.
 */
export function stillPage(): void {
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = 0;
  }
  for (const element of document.querySelectorAll<HTMLElement>("*"))
    element.style.scrollbarWidth = "none";
}

/** The folder a pass keeps its pictures in, what it found of each, and how many its page was written from. */
export interface Kept {
  readonly folder: string;
  readonly taken: Taken[];
  written?: number;
}

/** Keeps a picture of the page for the owner, and names how it differs from the approved one. */
export async function takePicture(page: Page, kept: Kept, name: string): Promise<string[]> {
  await page.evaluate(stillPage);
  const picture = await page.screenshot({ path: join(kept.folder, `${name}.png`) });
  const fault = await approvalFault(page, picture, name);
  kept.taken.push({ name, fault, approved: existsSync(approvedFile(name)) });
  return fault === undefined ? [] : [fault];
}

/**
 * Writes review.html beside the pictures a pass of `expected` pictures kept: the page of those
 * that wait for the owner. It links each approved picture from where the page lies, and notes how
 * many pictures it wrote the page from: a pass that ran out of time may take one more afterwards.
 * Returns the file.
 */
export function writeReview(kept: Kept, expected: number): string {
  const file = join(kept.folder, "review.html");
  const approvedFolder = relative(kept.folder, folder).split(sep).join("/");
  kept.written = kept.taken.length;
  writeFileSync(file, reviewPage({ taken: kept.taken, expected, approvedFolder }));
  return file;
}
