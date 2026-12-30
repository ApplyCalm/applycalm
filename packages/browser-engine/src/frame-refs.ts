// Which frame each ref of a read is in, and the document that frame showed then. A frame that loads
// another document takes only its own refs along, and leaves those of the others (snapshot.ts).
import type { JSHandle, Page } from "playwright-core";
import { withElement } from "./links.ts";

/** The document of each frame a read showed something of, by what the frame's refs start with. */
export type Documents = ReadonlyMap<string, JSHandle>;

// Playwright counts the elements of each frame by themselves, as in e7 and f2e7, and starts again
// with a new document. The refs of hidden controls are never given twice (labelled-refs.ts).
const FRAME_REF = /^((?:f\d+)?)e\d+$/;
const frameOf = (ref: string): string | undefined => FRAME_REF.exec(ref)?.[1];

/** The documents that hold the elements of `refs`, which a read of `tab` has just given. */
export async function documentsOf(tab: Page, refs: Iterable<string>): Promise<Documents> {
  // The first ref of a frame is its outermost element, which is the last one a page draws anew.
  const first = new Map<string, string>();
  for (const ref of refs) {
    const frame = frameOf(ref);
    if (frame !== undefined && !first.has(frame)) first.set(frame, ref);
  }
  const lookups = Array.from(first, async ([frame, ref]) => {
    const lookup = await withElement(tab, ref, (element) =>
      element.evaluateHandle((node) => node.ownerDocument),
    );
    return lookup.gone ? [] : [[frame, lookup.value] as const];
  });
  try {
    return new Map((await Promise.all(lookups)).flat());
  } catch (cause) {
    // One that failed fails them all at once. Each of the others lets its document go as it comes.
    void Promise.allSettled(lookups.map(async (one) => letDocumentsGo(new Map(await one))));
    throw cause;
  }
}

/** The frames of `documents` that show the same document still. */
export async function stillShown(documents: Documents): Promise<ReadonlySet<string>> {
  const frames = await Promise.all(
    Array.from(documents, async ([frame, shown]) => {
      const same = await shown
        .evaluate((was) => was === Reflect.get(globalThis, "document"))
        // A document that went took the world its handle lives in along.
        .catch(() => false);
      return same ? [frame] : [];
    }),
  );
  return new Set(frames.flat());
}

/** Those of `refs` that are in `frames`, and those of hidden controls, which name nothing new. */
export const refsIn = <A>(refs: ReadonlyMap<string, A>, frames: ReadonlySet<string>) =>
  new Map(
    [...refs].filter(([ref]) => {
      const frame = frameOf(ref);
      return frame === undefined || frames.has(frame);
    }),
  );

export const letDocumentsGo = (documents: Documents | undefined) =>
  Promise.all(Array.from(documents?.values() ?? [], (shown) => shown.dispose()));

/** Tells whether a frame of `tab` went from now, which may leave its address list as it was. */
export function framesGoing(tab: Page) {
  let went = false;
  const go = () => {
    went = true;
  };
  tab.on("framedetached", go);
  return { went: () => went, stop: () => tab.off("framedetached", go) };
}
