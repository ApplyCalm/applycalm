// Compares a picture the measured pass takes with the one the owner approved in
// docs/design/approved/. The app's own page decodes both, so no image package is needed.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";

const docs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "docs");
const folder = join(docs, "design", "approved");

/** The approved picture of a name such as `workspace/kestrel-en-light-usual`. */
export function approvedPicture(name: string): Buffer {
  const file = join(folder, `${name}.webp`);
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
  const [a, b] = await Promise.all(
    [taken, approved].map(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]), options);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context === null) throw new Error("The page gave no 2D canvas");
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    }),
  );
  if (a === undefined || b === undefined) throw new Error("A picture was not decoded");
  if (a.width !== b.width || a.height !== b.height)
    return `The size is ${a.width} by ${a.height}, not ${b.width} by ${b.height}`;
  let count = 0;
  const box = { top: a.height, start: a.width, bottom: -1, end: -1 };
  for (let index = 0; index < a.data.length; index += 4) {
    const same = [0, 1, 2, 3].every(
      (channel) =>
        Math.abs((a.data[index + channel] ?? 0) - (b.data[index + channel] ?? 0)) <= NOISE,
    );
    if (same) continue;
    count += 1;
    const x = (index / 4) % a.width;
    const y = Math.floor(index / 4 / a.width);
    Object.assign(box, {
      top: Math.min(box.top, y),
      bottom: Math.max(box.bottom, y),
      start: Math.min(box.start, x),
      end: Math.max(box.end, x),
    });
  }
  if (count === 0) return undefined;
  return `${count} pixels differ, from (${box.start}, ${box.top}) to (${box.end}, ${box.bottom})`;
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
  if (!existsSync(join(folder, `${name}.webp`))) return "no approved picture yet";
  const change = await pictureChange(page, taken, approvedPicture(name));
  return change === undefined ? undefined : `not the approved picture: ${change}`;
}
