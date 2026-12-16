// What the agent reads of a tab: its page as an accessibility tree, each element with a ref
// (ARCHITECTURE §4.2). Playwright connects through the relay at the first read.
import type { WebContents } from "electron";
import { type Browser, chromium, type Page } from "playwright-core";
import { elementsOf, type Seen } from "./elements.ts";
import { type FrameWatch, frameWatchOf } from "./frames.ts";
import { FAILED_PAGE, lookupFailure, onPublicWeb, type Resolve } from "./guard/public.ts";
import { linksOf } from "./links.ts";
import { childrenOf } from "./child-tabs.ts";
import { openRelay, relayTabOf } from "./relay.ts";
import { resolverOf } from "./resolver.ts";
import { onLoadWithoutDocument } from "./stopped.ts";
import { type Found, hideValues } from "./values-page.ts";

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
   * `persons_tab`: the tab is the person's, so the agent reads it no more (ARCHITECTURE §4.3).
   * `not_public`: the page or a frame of it is on this computer or the person's own network,
   * off the public web (§4.4), so nothing of it is given.
   * `host_not_found`: the tab shows Chromium's page for a load that failed at a host no lookup
   * finds, a dead link, which is not off the public web (Question 77).
   */
  | {
      readonly refused:
        | "no_page"
        | "page_changed"
        | "read_timed_out"
        | "persons_tab"
        | "not_public"
        | "host_not_found";
    };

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
   * Runs `use` on the tab with the elements its latest read showed, by ref, the tab's page and the
   * refs the guard found the person's in the document, each with its role and name, once every
   * read and act before it has ended. Gives nothing when the tab's page has not been
   * read since it came, so no ref names an element of it. It never connects Playwright.
   */
  readonly inRead: <A>(
    use: (
      tab: Page,
      seen: ReadonlyMap<string, Seen>,
      page: WebContents,
      guarded: ReadonlyMap<string, string>,
    ) => Promise<A>,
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
 * answers never stops loading, so the wait ends at its document. `onCommit` runs once a new
 * document is in, which a download or an empty answer never brings. Returns the wait, its end and
 * how the tab's last load failed while Chromium shows its page for that, as ERR_NAME_NOT_RESOLVED.
 */
function followDocument(page: WebContents, onNewDocument: () => void, onCommit: () => void) {
  // A page whose main response is in has committed its document, or does so at once.
  let ready = !page.isLoading() || !page.isWaitingForResponse();
  const waiting: (() => void)[] = [];
  let failure: string | undefined;
  // Chromium's page for a failed load commits with no did-navigate, so a document that does ends it.
  const committed = () => {
    failure = undefined;
    onCommit();
  };
  const there = () => {
    ready = true;
    for (const wake of waiting.splice(0)) wake();
  };
  const started = (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    ready = false;
    onNewDocument();
  };
  const fails = (...failed: [unknown, number, string, string, boolean]) => {
    const [, code, why, , isMainFrame] = failed;
    if (!isMainFrame || code === ABORTED) return;
    failure = why;
    there();
  };
  page.on("did-start-navigation", started);
  page.on("did-navigate", committed);
  page.on("dom-ready", there);
  page.on("did-stop-loading", there);
  page.on("did-fail-load", fails);
  // A load that leaves no new document leaves the one there.
  const unfollow = onLoadWithoutDocument(page, there);
  const wait = () => (ready ? Promise.resolve() : new Promise<void>((wake) => waiting.push(wake)));
  const stop = () => {
    page.off("did-start-navigation", started);
    page.off("did-navigate", committed);
    page.off("dom-ready", there);
    page.off("did-stop-loading", there);
    page.off("did-fail-load", fails);
    unfollow();
    there();
  };
  return { wait, stop, failure: () => failure };
}

interface Connection {
  readonly browser: Browser;
  readonly tab: Page;
}

async function connect(
  page: WebContents,
  limit: number,
  application?: number,
): Promise<Connection> {
  const browser = await chromium.connectOverCDP(
    await openRelay(relayTabOf(page), childrenOf(page, application)),
    { timeout: limit },
  );
  const tab = browser.contexts()[0]?.pages()[0];
  if (tab === undefined) {
    await browser.close();
    throw new Error("Playwright saw no page through the relay");
  }
  return { browser, tab };
}

/** Playwright's connection to `page` through the relay, made within `limit` when first needed. */
function connectionTo(page: WebContents, limit: number, application?: number) {
  let connection: Promise<Connection> | undefined;
  const forget = () => {
    connection = undefined;
  };
  return {
    /** The connection, made now when there is none, or again after it ended. */
    open: () => {
      if (connection !== undefined) return connection;
      const made = connect(page, limit, application);
      connection = made;
      void made.then(({ browser }) => browser.on("disconnected", forget), forget);
      return made;
    },
    /** The connection there is, without making one. */
    current: () => connection,
    end: async () => {
      const ending = connection;
      connection = undefined;
      // A connection that never opened has nothing to close. Its failure went to the read that
      // asked for it, or came after that read's time was up and it gave read_timed_out.
      const opened = await ending?.then(
        (made) => made,
        () => undefined,
      );
      await opened?.browser.close();
    },
  };
}

// A host's name, without the dot a fully written name ends with, as the guard reads it.
export const hostOf = (address: string) =>
  URL.canParse(address) ? new URL(address).hostname.replace(/\.$/, "") : "";

/** Why the agent may not read the page at `address`, if it may not. */
export function refusalAt(address: string): "no_page" | undefined {
  return hostOf(address) === "" ? "no_page" : undefined;
}

// A frame that failed to load shows Chromium's error page at no host, so a frame whose host the
// lookup cannot find came by another way, as through a proxy, and is not judged public.
const unfound = (cause: unknown) => {
  if (lookupFailure(cause) === undefined) throw cause;
  return false;
};

/** Chromium's name for how a lookup failed, as ERR_NAME_NOT_RESOLVED. Any other error rises. */
const failureOf = (cause: unknown) => {
  const failed = lookupFailure(cause);
  if (failed === undefined) throw cause;
  return failed;
};

/**
 * Whether a frame at one of `addresses` is off the public web. Playwright reads every frame,
 * though a page cannot read a frame from another site.
 */
async function offWeb(addresses: readonly string[], resolve: Resolve): Promise<boolean> {
  const judged = [...new Set(addresses)].map((address) =>
    onPublicWeb(address, resolve).catch(unfound),
  );
  return (await Promise.all(judged)).includes(false);
}

/**
 * Why a read gives nothing, if it gives nothing, from whether a frame is off the public web, what
 * the tab's own address gave, whether it is public or how its lookup failed, and whether the tab
 * shows Chromium's page for a load that failed as its name did not resolve. That page at a name no
 * lookup finds holds nothing of its host: a dead link. A host whose lookup failed any other way, as
 * offline, may be anywhere, and a page that loaded, or a load that failed any other way, at a host
 * no lookup finds came there by another way, as through a proxy.
 */
export function readRefusal(
  framesOff: boolean,
  at: boolean | string,
  failedPage: boolean,
): "not_public" | "host_not_found" | undefined {
  if (framesOff || at === false) return "not_public";
  if (at === true) return undefined;
  return at === "ERR_NAME_NOT_RESOLVED" && failedPage ? "host_not_found" : "not_public";
}

/**
 * Why a read gives nothing of `tab`, whose frames are at `frames` and whose own address is `at`,
 * if it gives nothing. The main frame's address, which is the tab's, is looked up once.
 */
async function offWebRefusal(
  tab: Page,
  frames: readonly string[],
  at: string,
  { resolve, failure }: Watching,
): Promise<"not_public" | "host_not_found" | undefined> {
  const [framesOff, atPublic] = await Promise.all([
    offWeb(
      frames.filter((address) => address !== at),
      resolve,
    ),
    onPublicWeb(at, resolve).catch(failureOf),
  ]);
  const unresolved = failure() === "ERR_NAME_NOT_RESOLVED";
  return readRefusal(framesOff, atPublic, unresolved && tab.mainFrame().url() === FAILED_PAGE);
}

/** Every frame's address, so a read can tell that none moved while it ran. */
const framesOf = (tab: Page) =>
  tab
    .frames()
    .map((frame) => frame.url())
    .join("\n");

/**
 * What a read judges the page's frames by: where their hosts lead, the documents they commit, and
 * the tab's own address, which is where its load failed while Chromium shows its page for that,
 * and how that load failed.
 */
interface Watching {
  readonly resolve: Resolve;
  readonly commits: () => number;
  readonly address: () => string;
  readonly failure: () => string | undefined;
}

const watchingOf = (
  page: WebContents,
  frames: FrameWatch,
  failure: () => string | undefined,
): Watching => ({
  resolve: resolverOf(page.session),
  commits: frames.commits,
  address: () => page.getURL(),
  failure,
});

/** The site an address is on, which a move within its page keeps, as a page's script may move. */
const siteOf = (address: string) => URL.parse(address)?.origin ?? address;

/** Tells whether a frame of `tab` went from now, which may leave its address list as it was. */
function framesGoing(tab: Page) {
  let went = false;
  const go = () => {
    went = true;
  };
  tab.on("framedetached", go);
  return { went: () => went, stop: () => tab.off("framedetached", go) };
}

/**
 * One read of `tab`, or nothing when a frame moved, went or came while it ran. Playwright meets
 * each frame of a page it has just connected to during its first read, so that read changes the
 * frames it knows. `found` holds the refs of the fields found the person's in the document.
 */
async function readOnce(
  tab: Page,
  found: Found,
  watching: Watching,
  went: () => boolean,
): Promise<Read | undefined> {
  const frames = framesOf(tab);
  const commits = watching.commits();
  const at = watching.address();
  // A frame may leave and come back while the page is read, which its address alone hides. A load
  // that fails again shows Chromium's page as before, and only the tab's address tells it moved.
  const changed = () =>
    framesOf(tab) !== frames ||
    watching.commits() !== commits ||
    went() ||
    siteOf(watching.address()) !== siteOf(at);
  // No frame moves, goes or commits a document by the read's end, so it held only those judged.
  const off = await offWebRefusal(tab, frames.split("\n"), at, watching);
  // A frame that moved meanwhile may be the one whose lookup failed, so the page is read again.
  if (changed()) return undefined;
  if (off !== undefined) return { result: { refused: off }, links: new Map() };
  const shown = await tab.ariaSnapshot({ mode: "ai" });
  if (changed()) return undefined;
  // A lookup in a frame that went fails, and then the page is read again.
  const moved = (cause: unknown) => {
    if (changed()) return undefined;
    throw cause;
  };
  // What the person put in a field only they fill is hidden before anything uses the read.
  const tree = await hideValues(tab, shown, found).catch(moved);
  if (tree === undefined) return undefined;
  const links = await linksOf(tab, tree).catch(moved);
  // The tab may have left its page while it was read.
  const address = tab.url();
  const after = refusalAt(address);
  if (after !== undefined) return { result: { refused: after }, links: new Map() };
  if (links === undefined) return undefined;
  // The title is read before the frames are checked, so it is the title of the page read.
  const title = await tab.title().catch(moved);
  if (title === undefined || changed()) return undefined;
  return { result: { read: { address, title, tree } }, links, seen: elementsOf(shown) };
}

interface Read {
  readonly result: SnapshotResult;
  readonly links: ReadonlyMap<string, string>;
  /** Each element of a read by its ref, with its name as the page gave it, for the guard. */
  readonly seen?: ReadonlyMap<string, Seen>;
}

/** Reads until the frames hold still, at most this many times. */
const READS = 3;

async function readStill(tab: Page, found: Found, watching: Watching, left: number): Promise<Read> {
  if (left === 0) return { result: { refused: "page_changed" }, links: new Map() };
  const going = framesGoing(tab);
  const read = await readOnce(tab, found, watching, going.went).finally(going.stop);
  return read ?? readStill(tab, found, watching, left - 1);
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

function collectHosts(named: Set<string>, links: ReadonlyMap<string, string>): void {
  for (const address of links.values()) if (hostOf(address) !== "") named.add(hostOf(address));
}

interface ReaderState {
  links: ReadonlyMap<string, string>;
  seen: ReadonlyMap<string, Seen> | undefined;
  documents: number;
  /** The refs of the fields found the person's in the document, theirs until another one comes. */
  readonly found: Found;
}

/** Forgets the refs found the person's, as a new document comes. */
function forgetFound(found: Found): void {
  found.theirs.clear();
  found.guarded.clear();
}

/** A reader's state before its first read. */
function newState(): ReaderState {
  const found: Found = { theirs: new Map(), guarded: new Map() };
  return { links: new Map(), seen: undefined, documents: 0, found };
}

function resetSnapshot(state: ReaderState): void {
  state.links = new Map();
  state.seen = undefined;
}

function applyRead(
  state: ReaderState,
  named: Set<string>,
  kept: boolean,
  found: Read,
): SnapshotResult {
  state.links = kept ? found.links : new Map();
  state.seen = kept ? found.seen : undefined;
  collectHosts(named, state.links);
  return found.result;
}

/**
 * Reads `page` for the agent. Playwright connects at the first snapshot, and again after
 * anything ends the connection, as a read that ran out of time does.
 */
export function pageReaderFor(
  page: WebContents,
  limit = READ_LIMIT_MS,
  initialHosts: Iterable<string> = [],
  application?: number,
): PageReader {
  const state = newState();
  const named = new Set<string>(initialHosts);
  const document = followDocument(
    page,
    () => {
      state.documents += 1;
      resetSnapshot(state);
    },
    () => forgetFound(state.found),
  );
  const frames = frameWatchOf(page);
  const closing = new AbortController();
  const closed = () => closing.signal.aborted;
  const inTurn = takingTurns();
  const playwright = connectionTo(page, limit, application);
  const watching = watchingOf(page, frames, document.failure);
  const read = async (late: Late): Promise<SnapshotResult | undefined> => {
    await document.wait();
    await frames.wait(limit, closing.signal);
    if (late.over || closed()) return undefined;
    const before = refusalAt(page.getURL());
    if (before !== undefined) return { refused: before };
    const { tab } = await playwright.open();
    const reading = state.documents;
    const found = await readStill(tab, state.found, watching, READS);
    if (late.over) return undefined;
    return applyRead(state, named, state.documents === reading, found);
  };
  const readInTime = async (): Promise<SnapshotResult> => {
    if (closed()) throw new Error("The page reader is closed");
    const result = await within(limit, read);
    if (result !== undefined) return result;
    resetSnapshot(state);
    await playwright.end();
    return { refused: "read_timed_out" };
  };
  return {
    snapshot: () => inTurn(readInTime),
    inTurn,
    inRead: (use) =>
      inTurn(async () => {
        const [open, shown] = [playwright.current(), state.seen];
        if (closed() || open === undefined || shown === undefined) return undefined;
        return use((await open).tab, shown, page, state.found.guarded);
      }),
    links: () => state.links,
    namedHosts: () => [...named],
    close: async () => {
      closing.abort();
      document.stop();
      await playwright.end();
    },
  };
}
