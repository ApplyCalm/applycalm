// Which pages of a tab answer a form, whatever sent it. The address of such a page can hold what
// the form carried, and asking for it again sends that again, so a change of browser profile opens
// the page before it instead (ARCHITECTURE §4.1). It only looks on: the guard has decided already.
import type { WebContents } from "electron";
import { framesOf } from "./frames.ts";
import { ABORTED } from "./page-owners.ts";
import type { Teller } from "./press-said.ts";
import type { Left } from "./send-watch.ts";

/** How the form that loads a page sends its fields: in the address, or beside it. */
type Sends = "GET" | "POST";

// A frame begins the load of its form this soon after the browser read the form's fields.
const BEGINS_WITHIN_MS = 1000;
const EMPTY = "about:blank";

/** The loads forms began, by the ids of the frames, which no two tabs share. */
export function formLoads() {
  // When the browser last read the fields of a form of each frame, until that frame begins a load.
  const read = new Map<number, number>();
  const loads = new Map<number, Sends>();
  return {
    /** The browser read the fields of a form in `frame`, as it does just before one leaves. */
    reads: (frame: number, at: number): void => {
      // One this old begins no load, and its frame may be gone.
      for (const [one, when] of read) if (at - when > BEGINS_WITHIN_MS) read.delete(one);
      read.set(frame, at);
    },
    /** One of `frames` opened a tab whose first frame is `to`, so what it read may load there. */
    passes: (frames: readonly number[], to: number): void => {
      for (const frame of frames) {
        const at = read.get(frame);
        if (at !== undefined) read.set(to, Math.max(at, read.get(to) ?? at));
        read.delete(frame);
      }
    },
    /** The frame `by` began to load `frame`. */
    starts: (frame: number, by: number | undefined, at: number): void => {
      loads.delete(frame);
      for (const one of [by, frame]) {
        const when = one === undefined ? undefined : read.get(one);
        if (when !== undefined && at - when <= BEGINS_WITHIN_MS) loads.set(frame, "GET");
        if (one !== undefined) read.delete(one);
      }
    },
    /** What loads `frame` now carries its fields beside the address, as only a form does. */
    posts: (frame: number): void => void loads.set(frame, "POST"),
    /** How the form that loads `frame` now sends its fields, or nothing when none does. */
    of: (frame: number): Sends | undefined => loads.get(frame),
    /** `frame` left its page. A form it had read may still be on its way to another frame. */
    gone: (frame: number): void => void loads.delete(frame),
    forget: (frame: number): void => {
      read.delete(frame);
      loads.delete(frame);
    },
  };
}

interface Shown {
  address: string;
  /** For each address an answer had, the page to open in its place, or nothing where none is. */
  readonly before: Map<string, string | undefined>;
}

/** The answers each tab showed, by the tab's id. */
export function formAnswers() {
  const tabs = new Map<number, Shown>();
  const again = (tab: number, address: string): string | undefined => {
    const before = tabs.get(tab)?.before;
    return before?.has(address) === true ? before.get(address) : address;
  };
  return {
    /** The tab `tab` shows the page at `address`, which answers the form `form` when one led there. */
    came: (tab: number, address: string, form: Sends | undefined): void => {
      const shown = tabs.get(tab);
      const last = shown === undefined ? undefined : again(tab, shown.address);
      // An empty tab has nothing to go back to, so its next page starts afresh.
      const before = address === EMPTY ? new Map<string, string>() : (shown?.before ?? new Map());
      // The form's own address asks for the empty form, unless the address carries the fields.
      if (form !== undefined)
        before.set(address, form === "GET" && last === address ? undefined : last);
      tabs.set(tab, { address, before });
    },
    /** The page the tab `tab` shows took the address `address` by itself, and is the same page. */
    moved: (tab: number, address: string): void => {
      const shown = tabs.get(tab);
      if (shown === undefined) return;
      if (shown.before.has(shown.address)) shown.before.set(address, again(tab, shown.address));
      shown.address = address;
    },
    /** What to open for the page at `address` of the tab `tab`: itself, or the one before a form. */
    again,
    forget: (tab: number): void => void tabs.delete(tab),
  };
}

const loads = formLoads();
const answers = formAnswers();

/** A frame of a page tells that the browser read the fields of a form there. */
export const formRead = (_page: WebContents, { frame }: Teller): void =>
  loads.reads(frame, Date.now());

/** `opener` opened the tab of `page`, which a form of it may load. */
export const carryForm = (opener: WebContents, page: WebContents): void =>
  loads.passes(
    opener.mainFrame.framesInSubtree.map(({ frameTreeNodeId }) => frameTreeNodeId),
    page.mainFrame.frameTreeNodeId,
  );

/** A form loads `page` itself, with its fields beside the address. */
export const formPosts = (page: WebContents): void => loads.posts(page.mainFrame.frameTreeNodeId);

/** Whether the request `left` of `page` is the load of a form, in the tab or in a frame of it. */
export function loadsForm(page: WebContents, { type, frame }: Pick<Left, "type" | "frame">) {
  const loaded = type === "mainFrame" ? page.mainFrame.frameTreeNodeId : frame;
  const isLoad = type === "mainFrame" || type === "subFrame";
  return isLoad && loaded !== undefined && loads.of(loaded) !== undefined;
}

/** What to open again for the page at `address` of the tab `tab`, or nothing. */
export const opensAgain = (tab: number, address: string): string | undefined =>
  answers.again(tab, address);

/** Notes, from now on, which pages of `page` answer a form. */
export function followAnswers(page: WebContents): void {
  const { id } = page;
  const main = page.mainFrame.frameTreeNodeId;
  // The frames inside it that began a load, until they left the page.
  const loaded = new Set<number>();
  const keepOnly = (frames: readonly { readonly frameTreeNodeId: number }[]) => {
    const stand = new Set(frames.map(({ frameTreeNodeId }) => frameTreeNodeId));
    for (const frame of loaded) {
      if (stand.has(frame)) continue;
      loaded.delete(frame);
      loads.gone(frame);
    }
  };
  page.on("did-start-navigation", ({ frame, initiator, isSameDocument }) => {
    if (frame === null || isSameDocument) return;
    // Taken first, as the look at the frames takes time of its own.
    const at = Date.now();
    keepOnly(framesOf(page));
    if (frame.frameTreeNodeId !== main) loaded.add(frame.frameTreeNodeId);
    loads.starts(frame.frameTreeNodeId, initiator?.frameTreeNodeId, at);
  });
  const came = (address: string) => {
    answers.came(id, address, loads.of(main));
    loads.forget(main);
  };
  page.on("did-navigate", (_event, address) => came(address));
  // Chromium's error page takes the address of the form that failed, and its site may have had it.
  page.on("did-fail-load", (...failed) => {
    const [, code, , address, isMainFrame] = failed;
    if (isMainFrame && code !== ABORTED) came(address);
  });
  page.on("did-navigate-in-page", (_event, address, isMainFrame) => {
    if (isMainFrame) answers.moved(id, address);
  });
  page.once("destroyed", () => {
    answers.forget(id);
    keepOnly([]);
    loads.forget(main);
  });
}
