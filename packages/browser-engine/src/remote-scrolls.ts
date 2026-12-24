// Whether what the phone's picture shows under a tap scrolled since (ARCHITECTURE §8). The scroll of
// the page itself is in the picture (remote-press.ts). This follows each frame's own, and that of the
// lists inside, in a world of ApplyCalm's own. A change here is the owner's to read line by line
// (rule 28).
import { Schema } from "effect";
import type { WebContents } from "electron";
import { followedOf, type Frame, framesOf, inFrame, type Pass } from "./remote-frames.ts";

const readView = Schema.decodeUnknownSync(
  Schema.Struct({ x: Schema.Number, y: Schema.Number, scrolls: Schema.Number }),
);
/** How far a frame is scrolled, and how many scrolls of the lists in it there were. */
export type FrameView = ReturnType<typeof readView>;

// A list that left the page is forgotten, or a page that goes on in one document would keep each.
// One that scrolled after a picture shows its start again when it comes back, so that picture stays
// an old one.
const VIEW = `() => {
  if (globalThis.listScrolls === undefined) {
    globalThis.listScrolls = { count: 0, last: new Map(), gone: 0, forgets: () => {
      for (const [list, at] of listScrolls.last) if (!list.isConnected) {
        listScrolls.last.delete(list);
        listScrolls.gone = Math.max(listScrolls.gone, at);
      }
    } };
    addEventListener("scroll", ({ target }) => {
      if (target === document) return;
      listScrolls.last.set(target, (listScrolls.count += 1));
      listScrolls.forgets();
    }, true);
  }
  listScrolls.forgets();
  return { x: scrollX, y: scrollY, scrolls: listScrolls.count };
}`;

// A list that holds the place moved what is there. With no place, any list in the frame may have.
const MOVED = `({ x, y, scrolls }, place) => {
  if (scrollX !== x || scrollY !== y || globalThis.listScrolls === undefined) return true;
  listScrolls.forgets();
  if (listScrolls.gone > scrolls) return true;
  return [...listScrolls.last].some(([list, at]) => {
    if (at <= scrolls) return false;
    const box = list.getBoundingClientRect();
    return place === null || (place.x >= box.x && place.x < box.x + box.width && place.y >= box.y && place.y < box.y + box.height);
  });
}`;

async function viewIn(page: WebContents, frame: Frame) {
  const { value } = await inFrame(page, frame, { script: VIEW, gives: "value" });
  return [frame.id, readView(value)] as const;
}

/** The view of each frame of `page` that answers. A tap in any other one asks for a new picture. */
export async function framesNow(page: WebContents): Promise<ReadonlyMap<string, FrameView>> {
  const sessions = [undefined, ...followedOf(page).sessions.values()];
  const all = await Promise.allSettled(sessions.map((session) => framesOf(page, session)));
  const frames = all.flatMap((one) => (one.status === "fulfilled" ? one.value : []));
  const views = await Promise.allSettled(frames.map((frame) => viewIn(page, frame)));
  return new Map(views.flatMap((one) => (one.status === "fulfilled" ? [one.value] : [])));
}

/** Whether a frame that a tap goes through, or a list under it, scrolled since `views`. */
export async function scrolledUnder(
  page: WebContents,
  views: ReadonlyMap<string, FrameView>,
  passes: readonly Pass[],
): Promise<boolean> {
  const moved = passes.map(async ({ frame, place }) => {
    const view = views.get(frame.id);
    if (view === undefined) return true;
    const args = [view, place ?? null];
    return (await inFrame(page, frame, { script: MOVED, args, gives: "value" })).value !== false;
  });
  return (await Promise.all(moved)).includes(true);
}
