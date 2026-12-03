// What the agent reads of a tab: its page as an accessibility tree, each element with a ref
// (ARCHITECTURE §4.2). Playwright connects through the relay, and only on a site that is not
// restricted (layer 5 of §4.4).
import type { WebContents, WebFrameMain } from "electron";
import { type Browser, chromium, type Page } from "playwright-core";
import { elementsOf, type Seen } from "./elements.ts";
import { isRestricted } from "./guard/restricted.ts";
import { linksOf, withElement } from "./links.ts";
import { openRelay, relayTabOf } from "./relay.ts";
import { onLoadWithoutDocument } from "./stopped.ts";

export interface Snapshot {
  readonly address: string;
  readonly title: string;
  /** Playwright's tree for an AI, one line per element, each that can be acted on with a ref. */
  readonly tree: string;
}

export type SnapshotResult =
  | { readonly read: Snapshot }
  /**
   * `page_changed`: a frame moved or went while the page was read, so nothing of it is given.
   * `read_timed_out`: the page gave no read within the reader's limit, as one still loading does.
   */
  | { readonly refused: "restricted_site" | "no_page" | "page_changed" | "read_timed_out" };

export interface PageReader {
  readonly snapshot: () => Promise<SnapshotResult>;
  /** Each link of the last read of the tab's page, by its ref, with the address it points to. */
  readonly links: () => ReadonlyMap<string, string>;
  /**
   * Every host a link of this reader's reads pointed to (ARCHITECTURE §4.4, layer 1). They are
   * the hosts of one application, so a run makes one reader for each application.
   */
  readonly namedHosts: () => readonly string[];
  /**
   * Runs `use` on the tab with the elements its latest read showed, by ref, once every read and
   * act before it has ended. Gives nothing when the tab's page has not been read since it came, so
   * no ref names an element of it. It never connects Playwright.
   */
  readonly inRead: <A>(
    use: (tab: Page, seen: ReadonlyMap<string, Seen>) => Promise<A>,
  ) => Promise<A | undefined>;
  /**
   * Runs `step` once every read and act before it has ended, and holds each after it until it
   * ends, as a move between pages does, so no act runs on a page the tab is leaving.
   */
  readonly inTurn: <A>(step: () => Promise<A>) => Promise<A>;
  /** Ends the reader and Playwright's connection. The tab stays open, and the person keeps using it. */
  readonly close: () => Promise<void>;
}

// Chromium gives -3, ERR_ABORTED, when a newer navigation replaces one, which is no failure.
const ABORTED = -3;

/**
 * Follows whether the tab's document is there to read: from a new page's start until its document
 * is parsed, its load fails or the tab stops loading. Playwright that connects while a document
 * commits waits on a world the page discarded, as T3 Code found. A page whose picture never
 * answers never stops loading, so the wait ends at its document. Returns the wait and its end.
 */
function followDocument(page: WebContents, onNewDocument: () => void) {
  // A page whose main response is in has committed its document, or does so at once.
  let ready = !page.isLoading() || !page.isWaitingForResponse();
  const waiting: (() => void)[] = [];
  const there = () => {
    ready = true;
    for (const wake of waiting.splice(0)) wake();
  };
  const started = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    ready = false;
    onNewDocument();
  };
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, , , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) there();
  };
  page.on("did-start-navigation", started);
  page.on("dom-ready", there);
  page.on("did-stop-loading", there);
  page.on("did-fail-load", failed);
  // A load that leaves no new document leaves the one there.
  const unfollow = onLoadWithoutDocument(page, there);
  const wait = () => (ready ? Promise.resolve() : new Promise<void>((wake) => waiting.push(wake)));
  const stop = () => {
    page.off("did-start-navigation", started);
    page.off("dom-ready", there);
    page.off("did-stop-loading", there);
    page.off("did-fail-load", failed);
    unfollow();
    there();
  };
  return { wait, stop };
}

/** What Electron tells of a frame's navigation as it starts. */
interface Start {
  readonly isMainFrame: boolean;
  readonly isSameDocument: boolean;
  readonly frame: WebFrameMain | null;
}

/**
 * Follows the frames of the tab's page that have begun to load a document and not yet committed
 * it. Playwright, when it connects meanwhile, does not know such a frame, so a read would show it
 * empty where a connection made before shows its document.
 */
function followFrames(page: WebContents) {
  const coming = new Set<number>();
  // A frame with no document of its own yet, on a page still loading, may be on its way already.
  if (page.isLoading())
    for (const frame of page.mainFrame.framesInSubtree)
      if (frame.parent !== null && ["", "about:blank"].includes(frame.url))
        coming.add(frame.frameTreeNodeId);
  const waiting: (() => void)[] = [];
  const settle = () => {
    if (coming.size === 0) for (const wake of waiting.splice(0)) wake();
  };
  // A frame's document commits, or fails to, in the frame's own process.
  const ended = (isMainFrame: boolean, processId: number, routingId: number) => {
    const frame = isMainFrame
      ? undefined
      : page.mainFrame.framesInSubtree.find(
          (each) => each.processId === processId && each.routingId === routingId,
        );
    if (frame !== undefined) coming.delete(frame.frameTreeNodeId);
    settle();
  };
  const started = ({ isMainFrame, isSameDocument, frame }: Start) => {
    if (isSameDocument) return;
    if (isMainFrame) coming.clear();
    else if (frame !== null) coming.add(frame.frameTreeNodeId);
  };
  const committed = (...navigated: [unknown, string, number, string, boolean, number, number]) =>
    ended(navigated[4], navigated[5], navigated[6]);
  const failed = (...failure: [unknown, number, string, string, boolean, number, number]) =>
    ended(failure[4], failure[5], failure[6]);
  // A tab that stops loading has no frame on its way.
  const stopped = () => {
    coming.clear();
    settle();
  };
  page.on("did-start-navigation", started);
  page.on("did-frame-navigate", committed);
  page.on("did-fail-load", failed);
  page.on("did-stop-loading", stopped);
  return {
    /** Waits until no frame is on its way, for `limit` milliseconds at most. */
    wait: async (limit: number) => {
      if (coming.size === 0) return;
      const { promise, resolve } = Promise.withResolvers<void>();
      waiting.push(resolve);
      const timer = setTimeout(resolve, limit);
      await promise;
      clearTimeout(timer);
    },
    stop: () => {
      page.off("did-start-navigation", started);
      page.off("did-frame-navigate", committed);
      page.off("did-fail-load", failed);
      page.off("did-stop-loading", stopped);
      stopped();
    },
  };
}

interface Connection {
  readonly browser: Browser;
  readonly tab: Page;
}

async function connect(page: WebContents, limit: number): Promise<Connection> {
  const browser = await chromium.connectOverCDP(await openRelay(relayTabOf(page)), {
    timeout: limit,
  });
  const tab = browser.contexts()[0]?.pages()[0];
  if (tab === undefined) {
    await browser.close();
    throw new Error("Playwright saw no page through the relay");
  }
  return { browser, tab };
}

/** Playwright's connection to `page` through the relay, made within `limit` when first needed. */
function connectionTo(page: WebContents, limit: number) {
  let connection: Promise<Connection> | undefined;
  const forget = () => {
    connection = undefined;
  };
  return {
    /** The connection, made now when there is none, or again after it ended. */
    open: () => {
      if (connection !== undefined) return connection;
      const made = connect(page, limit);
      connection = made;
      void made.then(({ browser }) => browser.on("disconnected", forget), forget);
      return made;
    },
    /** The connection there is, without making one. */
    current: () => connection,
    end: async () => {
      const ending = connection;
      connection = undefined;
      if (ending !== undefined) await (await ending).browser.close();
    },
  };
}

// A host's name, without the dot a fully written name ends with, as the guard reads it.
export const hostOf = (address: string) =>
  URL.canParse(address) ? new URL(address).hostname.replace(/\.$/, "") : "";

/** Why the agent may not read the page at `address`, if it may not. */
export function refusalAt(address: string): "restricted_site" | "no_page" | undefined {
  const host = hostOf(address);
  if (host === "") return "no_page";
  return isRestricted(host) ? "restricted_site" : undefined;
}

/** What the agent reads in place of a frame from a restricted site, as the owner chose on 2026-12-02. */
export const RESTRICTED_FRAME = "iframe: from a restricted site, not read";

// A frame's own line in Playwright's tree. Text on a page is quoted after a role, so it cannot
// start a line of its own.
const FRAME_LINE = /^( *)- iframe\b.*\[ref=([a-z0-9]+)\]/;

/**
 * The tree with each frame from a restricted site left out, with all it holds (layer 5 of
 * ARCHITECTURE §4.4). `siteOf` gives the host of the page in the frame a ref names, or nothing
 * when that frame is gone, and then no tree is given at all.
 */
export async function withoutRestrictedFrames(
  tree: string,
  siteOf: (ref: string) => Promise<string | undefined>,
): Promise<string | undefined> {
  const lines = tree.split("\n");
  const refs = lines.flatMap((line) => FRAME_LINE.exec(line)?.[2] ?? []);
  const sites = new Map(
    await Promise.all(refs.map(async (ref) => [ref, await siteOf(ref)] as const)),
  );
  if ([...sites.values()].includes(undefined)) return undefined;
  const kept: string[] = [];
  let droppedAt: number | undefined;
  for (const line of lines) {
    const indent = line.length - line.trimStart().length;
    if (droppedAt !== undefined && indent > droppedAt) continue;
    droppedAt = undefined;
    const ref = FRAME_LINE.exec(line)?.[2];
    const restricted = ref !== undefined && isRestricted(sites.get(ref) ?? "");
    kept.push(restricted ? `${" ".repeat(indent)}- ${RESTRICTED_FRAME}` : line);
    if (restricted) droppedAt = indent;
  }
  return kept.join("\n");
}

/**
 * The host of the page in the frame `ref` names, "" for a frame the page wrote itself, such as
 * about:blank, or nothing when the frame is gone.
 */
async function frameSiteOf(tab: Page, ref: string): Promise<string | undefined> {
  const found = await withElement(tab, ref, async (frame) => (await frame.contentFrame())?.url());
  return found.gone || found.value === undefined ? undefined : hostOf(found.value);
}

/** Every frame's address, so a read can tell that none moved while it ran. */
const framesOf = (tab: Page) =>
  tab
    .frames()
    .map((frame) => frame.url())
    .join("\n");

/**
 * One read of `tab`, or nothing when a frame moved, went or came while it ran. Playwright meets
 * each frame of a page it has just connected to during its first read, so that read changes the
 * frames it knows.
 */
async function readOnce(tab: Page): Promise<Read | undefined> {
  const frames = framesOf(tab);
  const tree = await withoutRestrictedFrames(await tab.ariaSnapshot({ mode: "ai" }), (ref) =>
    frameSiteOf(tab, ref),
  );
  if (tree === undefined || framesOf(tab) !== frames) return undefined;
  // Links come from the tree as given, so a restricted site's frame names none.
  const links = await linksOf(tab, tree);
  // The page may have moved to another site while it was read.
  const address = tab.url();
  const after = refusalAt(address);
  if (after !== undefined) return { result: { refused: after }, links: new Map() };
  if (links === undefined || framesOf(tab) !== frames) return undefined;
  return { result: { read: { address, title: await tab.title(), tree } }, links };
}

interface Read {
  readonly result: SnapshotResult;
  readonly links: ReadonlyMap<string, string>;
}

/** Reads until the frames hold still, at most this many times. */
const READS = 3;

async function readStill(tab: Page, left: number): Promise<Read> {
  if (left === 0) return { result: { refused: "page_changed" }, links: new Map() };
  return (await readOnce(tab)) ?? readStill(tab, left - 1);
}

/** How long a read waits for the page, as T3 Code's snapshot waits 10 s (Questions 29). */
export const READ_LIMIT_MS = 10_000;

/** Tells a step that its time is up. */
interface Late {
  over: boolean;
}

/** Runs `step` for `limit` milliseconds at most, and gives nothing once the time is up. */
async function within<A>(
  limit: number,
  step: (late: Late) => Promise<A | undefined>,
): Promise<A | undefined> {
  const late: Late = { over: false };
  const { promise: expired, resolve: expire } = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => {
    late.over = true;
    expire(undefined);
  }, limit);
  try {
    return await Promise.race([step(late), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs each step it is given once every step before it has ended. */
function takingTurns() {
  let turns: Promise<unknown> = Promise.resolve();
  return <A>(step: () => Promise<A>): Promise<A> => {
    const turn = turns.then(step);
    turns = Promise.allSettled([turn]);
    return turn;
  };
}

/**
 * Reads `page` for the agent. Playwright connects at the first snapshot of a site that is not
 * restricted, so a restricted site is never touched, and again after anything ends the connection.
 */
export function pageReaderFor(page: WebContents, limit = READ_LIMIT_MS): PageReader {
  let links: ReadonlyMap<string, string> = new Map();
  // The elements of the latest read of the page the tab shows, or nothing before it is read.
  let seen: ReadonlyMap<string, Seen> | undefined;
  const named = new Set<string>();
  let documents = 0;
  // A new page's refs name nothing until it is read.
  const document = followDocument(page, () => {
    documents += 1;
    links = new Map();
    seen = undefined;
  });
  const frames = followFrames(page);
  // Reads and acts take turns, so an act names an element of the read before it.
  const inTurn = takingTurns();
  let closed = false;
  const playwright = connectionTo(page, limit);
  // A read whose time is up changes nothing, as the read after it may have begun.
  const read = async (late: Late): Promise<SnapshotResult | undefined> => {
    await document.wait();
    // A frame that never answers holds the read to its limit, as it holds T3 Code's snapshot.
    await frames.wait(limit);
    // A reader closed while the read waited connects nothing.
    if (late.over || closed) return undefined;
    const before = refusalAt(page.getURL());
    if (before !== undefined) return { refused: before };
    const { tab } = await playwright.open();
    const reading = documents;
    const { result, links: found } = await readStill(tab, READS);
    if (late.over) return undefined;
    // A page that came while the read ran is not the one its links and refs were taken from.
    const kept = documents === reading;
    links = kept ? found : new Map();
    seen = kept && "read" in result ? elementsOf(result.read.tree) : undefined;
    for (const address of links.values()) if (hostOf(address) !== "") named.add(hostOf(address));
    return result;
  };
  const readInTime = async (): Promise<SnapshotResult> => {
    if (closed) throw new Error("The page reader is closed");
    const result = await within(limit, read);
    if (result !== undefined) return result;
    links = new Map();
    seen = undefined;
    // Ending the connection ends each call of Playwright the late read still waits on.
    await playwright.end();
    return { refused: "read_timed_out" };
  };
  return {
    snapshot: () => inTurn(readInTime),
    inTurn,
    inRead: (use) =>
      inTurn(async () => {
        const [open, shown] = [playwright.current(), seen];
        if (closed || open === undefined || shown === undefined) return undefined;
        return use((await open).tab, shown);
      }),
    links: () => links,
    namedHosts: () => [...named],
    close: async () => {
      closed = true;
      document.stop();
      frames.stop();
      await playwright.end();
    },
  };
}
