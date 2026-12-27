// What the agent reads of a tab: its page as an accessibility tree, each element with a ref
// (ARCHITECTURE §4.2). Playwright connects through the relay at the first read.
import type { WebContents } from "electron";
import type { Page } from "playwright-core";
import {
  asideOf,
  forgetRead,
  forgetsInTurn,
  type KeptRead,
  lastReadOf,
  nowOf,
  type ReadsAside,
  takingTurns,
  timedReads,
} from "./aside.ts";
import { asksPerson } from "./asks-person.ts";
import { byAgent } from "./box-owner.ts";
import { type BoxesRead, type BoxesTold, boxWaits, onceFree, readsBoxes } from "./boxes.ts";
import { childPagesOf } from "./child-tabs.ts";
import type { Seen } from "./elements.ts";
import { failedLoadOf } from "./failed-load.ts";
import { withFileTypes } from "./file-types.ts";
import { type Documents, documentsOf, framesGoing, letDocumentsGo } from "./frame-refs.ts";
import { framesKnown } from "./frames-known.ts";
import { type FrameWatch, frameWatchOf } from "./frames.ts";
import { FAILED_PAGE, lookupFailure, onPublicWeb, type Resolve } from "./guard/public.ts";
import { readLabelled } from "./labelled.ts";
import { linksOf } from "./links.ts";
import { type Found, forgetFound, noneFound } from "./marks.ts";
import { connectionTo } from "./connection.ts";
import { readableFor } from "./page-owners.ts";
import { resolverOf } from "./resolver.ts";
import { onLoadWithoutDocument } from "./stopped.ts";
import { hideValues } from "./values-page.ts";

export interface Snapshot {
  readonly address: string;
  readonly title: string;
  /** Playwright's tree for an AI, one line per element, each that can be acted on with a ref. */
  readonly tree: string;
}

export type SnapshotResult =
  /** `boxes`: what the page's boxes told since the last read, when it opened any (§4.3). */
  | { readonly read: Snapshot; readonly boxes?: BoxesTold }
  /**
   * `page_changed`: a frame moved or went while the page was read, so nothing of it is given.
   * `read_timed_out`: the page gave no read within the reader's limit, as one still loading does.
   * `persons_tab`: the tab is the person's, so the agent reads it no more (ARCHITECTURE §4.3).
   * `not_public`: the page or a frame is off the public web, or the reader could not check
   * its host before the deadline (§4.4).
   * `page_box`: the read ran out of time while a box the person has yet to answer holds the page.
   * `host_not_found`: Chromium still shows its error page because the host name did not resolve
   * when the tab tried to load it, even if a later lookup succeeds (Question 77).
   */
  | {
      readonly refused:
        | "no_page"
        | "page_changed"
        | "read_timed_out"
        | "persons_tab"
        | "not_public"
        | "page_box"
        | "host_not_found";
    };

export interface PageReader {
  /** Once `stops` aborts, the page is the person's and the reader keeps nothing of it. */
  readonly snapshot: (stops?: AbortSignal) => Promise<SnapshotResult>;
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
   * read and act before it has ended. Gives nothing when the tab's page has not been read since it
   * came, so no ref names an element of it, and while a box holds it. It never connects Playwright.
   */
  readonly inRead: <A>(
    use: (
      tab: Page,
      seen: ReadonlyMap<string, Seen>,
      page: WebContents,
      found: Found,
    ) => Promise<A>,
  ) => Promise<A | undefined>;
  /**
   * Reads what the tab shows now, within `inRead`, by the refs of the agent's last read, for an act
   * the person is asked about, or nothing when the page takes too long. The agent sees nothing of
   * it, and its last read stays as it was, but for the frames that show another document since.
   */
  readonly shownNow: (tab: Page) => Promise<ReadonlyMap<string, Seen> | undefined>;
  /**
   * Reads the tab for the person, as `snapshot` does for the agent, and runs `use` on what it gave
   * before any other read or act. The agent's last read, the hosts it may open and what boxes told
   * stay as they were, so it learns nothing from this one, also when it fails, runs out of time or
   * is stopped. Only a frame that shows another document since takes its part of that read along.
   */
  readonly aside: ReadsAside;
  /** Whether a read or the guard found a field of the tab's document that only the person fills. */
  readonly foundPersons: () => boolean;
  /** Whether a box that waits for the person holds the reads and the acts of the tab. */
  readonly boxWaits: () => boolean;
  /**
   * Runs `step` once every read and act before it has ended, and holds each after it until it
   * ends, as a move between pages does, so no act runs on a page the tab is leaving.
   */
  readonly inTurn: <A>(step: () => Promise<A>) => Promise<A>;
  /**
   * Forgets what the agent's last read showed, once every read and act before it has ended. The
   * fields found the person's stay theirs, and the next act needs a read of its own.
   */
  readonly forget: () => Promise<void>;
  /** Ends the reader and Playwright's connection. The tab stays open, and the person keeps using it. */
  readonly close: () => Promise<void>;
}

// Chromium gives -3, ERR_ABORTED, when a newer navigation replaces one, which is no failure.
const ABORTED = -3;

/**
 * Follows whether the tab's document is there to read: from a new page's start until its document
 * is parsed, its load fails or the tab stops loading. Playwright that connects while a document
 * commits waits on a world the page discarded, as T3 Code found. A page whose picture never
 * answers never stops loading, so the wait ends at its document. `state` forgets what was the
 * person's once a new document is in, which a download or an empty answer never brings. Returns
 * the wait and its end.
 */
function followDocument(page: WebContents, state: ReaderState) {
  const onCommit = () => forgetFound(state.found);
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
    leaveDocument(state);
  };
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, , , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) there();
  };
  page.on("did-start-navigation", started);
  page.on("did-navigate", onCommit);
  page.on("dom-ready", there);
  page.on("did-stop-loading", there);
  page.on("did-fail-load", failed);
  // A load that leaves no new document leaves the one there.
  const unfollow = onLoadWithoutDocument(page, there);
  const wait = () => (ready ? Promise.resolve() : new Promise<void>((wake) => waiting.push(wake)));
  const stop = () => {
    page.off("did-start-navigation", started);
    page.off("did-navigate", onCommit);
    page.off("dom-ready", there);
    page.off("did-stop-loading", there);
    page.off("did-fail-load", failed);
    unfollow();
    there();
  };
  return { wait, stop };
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

// A later lookup cannot replace Chromium's error page. A loaded page whose host no lookup
// finds may have come through a proxy, so only a load that failed to resolve is a dead link.
export function readRefusal(
  framesOff: boolean,
  at: boolean | string,
  failedPage: boolean,
): "not_public" | "host_not_found" | undefined {
  if (framesOff || at === false) return "not_public";
  if (at === true) return failedPage ? "host_not_found" : undefined;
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
  const others = new Set(frames);
  others.delete(at);
  return lookupRefusal(
    [...others].map((address) => onPublicWeb(address, resolve).catch(unfound)),
    onPublicWeb(at, resolve).catch(failureOf),
    () => failure() === "ERR_NAME_NOT_RESOLVED" && tab.mainFrame().url() === FAILED_PAGE,
  );
}

export async function lookupRefusal(
  frames: readonly Promise<boolean>[],
  at: Promise<boolean | string>,
  failedPage: () => boolean,
): Promise<"not_public" | "host_not_found" | undefined> {
  // A slow lookup must not turn a known refusal into a timeout. Only a refusal that ends
  // the turn can decide before every lookup answers.
  const { promise: blocked, resolve: block } = Promise.withResolvers<"not_public">();
  const check = (framesOff: boolean, result: boolean | string, failed: boolean) => {
    const reason = readRefusal(framesOff, result, failed);
    if (reason === "not_public") block(reason);
    return reason;
  };
  const main = at.then((result) => check(false, result, failedPage()));
  const others = frames.map(async (frame) => check(!(await frame), true, false));
  const all = Promise.all([main, ...others]);
  return Promise.race([blocked, all.then(([reason]) => reason)]);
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
 * and how that load failed. `boxes` begins what the read tells of the page's boxes.
 */
interface Watching {
  readonly time: ReadTime;
  readonly resolve: Resolve;
  readonly commits: () => number;
  readonly address: () => string;
  readonly failure: () => string | undefined;
  readonly boxes: () => BoxesRead | undefined;
  /** Waits until Playwright's `tab` knows each frame the page shows (frames-known.ts). */
  readonly known: (tab: Page, time: ReadTime) => Promise<void>;
}

const watchingOf = (page: WebContents, frames: FrameWatch, document: () => number) => ({
  resolve: resolverOf(page.session),
  commits: frames.commits,
  address: () => page.getURL(),
  failure: failedLoadOf(page),
  boxes: () => readsBoxes(page),
  known: (tab: Page, time: ReadTime) => framesKnown({ page, document }, tab, time),
});

/** The site an address is on, which a move within its page keeps, as a page's script may move. */
const siteOf = (address: string) => URL.parse(address)?.origin ?? address;

/**
 * One read of `tab`, or nothing when a frame moved, went or came while it ran. Playwright meets
 * each frame of a page it has just connected to during its first read, so that read changes the
 * frames it knows. `state` holds the refs of the fields found the person's in the document, and
 * what its last read showed.
 */
async function readOnce(
  tab: Page,
  state: ReaderState,
  watching: Watching,
  went: () => boolean,
): Promise<Read | undefined> {
  const frames = framesOf(tab);
  const commits = watching.commits();
  const at = watching.address();
  // A frame may leave and come back while the page is read, which its address alone hides. A load
  // that fails again shows Chromium's page as before, and only the tab's address tells it moved.
  const movedSite = () => siteOf(watching.address()) !== siteOf(at);
  const framesChanged = () => framesOf(tab) !== frames || watching.commits() !== commits || went();
  const changed = () => movedSite() || framesChanged();
  // No frame moves, goes or commits a document by the read's end, so it held only those judged.
  const off = await checkedPage(
    offWebRefusal(tab, frames.split("\n"), at, watching),
    watching.time,
    framesChanged,
    movedSite,
  );
  if (off === "retry") return undefined;
  if (off !== undefined) return { result: { refused: off }, links: new Map() };
  const boxes = watching.boxes();
  // A lookup in a frame that went fails, and then the page is read again.
  const moved = (cause: unknown) => {
    if (changed()) return undefined;
    throw cause;
  };
  const shown = await readLabelled(tab, state.seen).catch(moved);
  if (shown === undefined || changed()) return undefined;
  // What the person put in a field only they fill is hidden before anything uses the read.
  const [tree, asks] = await Promise.all([
    hideValues(tab, shown, state.found).catch(moved),
    asksPerson(tab, shown.tree).catch(moved),
  ]);
  if (asks === true || state.found.theirs.size > 0) boxes?.asksPerson();
  if (tree === undefined || asks === undefined) return undefined;
  const [links, typed, documents] = await Promise.all([
    linksOf(tab, tree).catch(moved),
    withFileTypes(tab, tree).catch(moved),
    documentsOf(tab, shown.seen.keys()).catch(moved),
  ]);
  // The tab may have left its page while it was read.
  const address = tab.url();
  const after = refusalAt(address);
  if (after !== undefined) return { result: { refused: after }, links: new Map() };
  if (links === undefined || typed === undefined || documents === undefined) return undefined;
  // The title is read before the frames are checked, so it is the title of the page read.
  const title = await tab.title().catch(moved);
  if (title === undefined || changed()) return undefined;
  const read = { address, title, tree: typed };
  return { result: { read }, links, seen: shown.seen, documents, boxes };
}

interface Read {
  readonly result: SnapshotResult;
  readonly links: ReadonlyMap<string, string>;
  /** Each element of a read by its ref, with its name as the page gave it, for the guard. */
  readonly seen?: ReadonlyMap<string, Seen>;
  /** The document of each frame it showed, before the frames were found to hold still. */
  readonly documents?: Documents;
  readonly boxes?: BoxesRead | undefined;
}

/** Reads until the frames hold still, at most this many times. */
const READS = 3;

async function readStill(
  tab: Page,
  state: ReaderState,
  watching: Watching,
  left: number,
): Promise<Read> {
  if (left === 0) return { result: { refused: "page_changed" }, links: new Map() };
  await watching.known(tab, watching.time);
  const going = framesGoing(tab);
  const read = await readOnce(tab, state, watching, going.went).finally(going.stop);
  return read ?? readStill(tab, state, watching, left - 1);
}

/** How long a read waits for the page, as T3 Code's snapshot waits 10 s (Questions 29). */
export const READ_LIMIT_MS = 10_000;

/** Tells a step that its time is up. */
interface ReadTime {
  over: boolean;
  checking: boolean;
}

export async function checkedPage(
  lookup: Promise<"not_public" | "host_not_found" | undefined>,
  time: ReadTime,
  changed: () => boolean,
  movedSite: () => boolean,
) {
  time.checking = true;
  const off = await lookup;
  // A late answer belongs to a read that has already closed its connection.
  if (time.over) return "not_public";
  time.checking = false;
  if (movedSite()) return "retry";
  // A frame change can invalidate a successful read, but cannot clear a refusal on this site.
  if (off !== "not_public" && changed()) return "retry";
  return off;
}

/**
 * What `step` reads within `limit` milliseconds. A read that runs out of time, or whose `stops`
 * aborts, ends at once, and `cleanup` then ends what it still does.
 */
export async function readWithin(
  limit: number,
  step: (late: ReadTime) => Promise<SnapshotResult | undefined>,
  cleanup: () => Promise<void>,
  stops?: AbortSignal,
): Promise<SnapshotResult> {
  if (stops?.aborted) return { refused: "page_changed" };
  const late: ReadTime = { over: false, checking: false };
  const { promise: expired, resolve: expire } = Promise.withResolvers<undefined>();
  const end = () => {
    late.over = true;
    expire(undefined);
  };
  const timer = setTimeout(end, limit);
  stops?.addEventListener("abort", end, { once: true });
  try {
    const result = await Promise.race([step(late), expired]);
    if (result !== undefined) return result;
    const refused = late.checking ? "not_public" : "read_timed_out";
    await cleanup();
    return { refused: stops?.aborted ? "page_changed" : refused };
  } finally {
    clearTimeout(timer);
    stops?.removeEventListener("abort", end);
  }
}

function collectHosts(named: Set<string>, links: ReadonlyMap<string, string>): void {
  for (const address of links.values()) if (hostOf(address) !== "") named.add(hostOf(address));
}

interface ReaderState extends KeptRead {
  documents: number;
  /** The refs of the fields found the person's in the document, theirs until another one comes. */
  readonly found: Found;
}

/** A reader's state before its first read. */
function newState(): ReaderState {
  const nothing = { links: new Map(), seen: undefined, shown: new Map() };
  return { ...nothing, documents: 0, commits: 0, found: noneFound() };
}

/** Forgets what the last read showed, as the tab starts to load another document. */
function leaveDocument(state: ReaderState): void {
  state.documents += 1;
  forgetRead(state);
}

async function applyRead(
  state: ReaderState,
  named: Set<string>,
  kept: boolean,
  found: Read,
): Promise<SnapshotResult> {
  const { shown } = state;
  state.links = kept ? found.links : new Map();
  state.seen = kept ? found.seen : undefined;
  state.shown = found.documents ?? new Map();
  collectHosts(named, state.links);
  const { result, boxes } = found;
  const told = "read" in result ? boxes?.take() : undefined;
  await letDocumentsGo(shown);
  return told === undefined ? result : { ...result, boxes: told };
}

/** `result` of a read, or the box as its reason when it waited for one in vain, as `held` says. */
function unlessBox(held: () => boolean, result: SnapshotResult): SnapshotResult {
  const late = "refused" in result && result.refused === "read_timed_out";
  return late && held() ? { refused: "page_box" } : result;
}

/** Whether a box that waits for the person holds a read of `page`, and what waits until none does. */
function boxesOn(
  page: WebContents,
  playwright: ReturnType<typeof connectionTo>,
  application: number | undefined,
) {
  // Playwright that connects meets every tab the page opened, and a box in one holds it.
  const held = () =>
    boxWaits(page) ||
    (playwright.current() === undefined && childPagesOf(page, application).some(boxWaits));
  return { held, free: () => new Promise<void>((gone) => onceFree(held, gone)) };
}

/**
 * Whether `page` shows another application's page than `application`'s. It stays until this one's
 * own opens, with what is filled in there.
 */
const isOthers = (page: WebContents, application: number | undefined): boolean =>
  application !== undefined && !readableFor(page, application);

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
  const [state, inTurn] = [newState(), takingTurns()];
  const named = new Set<string>(initialHosts);
  const frames = frameWatchOf(page);
  // How a load failed is noted before the read the failure wakes goes on.
  const watching = watchingOf(page, frames, () => state.documents);
  const document = followDocument(page, state);
  const closing = new AbortController();
  const closed = () => closing.signal.aborted;
  const playwright = connectionTo(page, limit, application);
  const { held, free } = boxesOn(page, playwright, application);
  const read = async (late: ReadTime, aside: boolean): Promise<SnapshotResult | undefined> => {
    await document.wait();
    await Promise.all([frames.wait(limit, closing.signal), free()]);
    if (late.over || closed()) return undefined;
    const before = refusalAt(page.getURL());
    if (before !== undefined) return { refused: before };
    if (isOthers(page, application)) return { refused: "no_page" };
    const open = await playwright.open();
    if (open === undefined || late.over || closed()) return undefined;
    const reading = state.documents;
    const found = await readStill(open.tab, state, { ...watching, time: late }, READS);
    if (late.over) return undefined;
    // The tab may have gone back to one while this waited, and the read is of what it shows since.
    if (isOthers(page, application)) return { refused: "no_page" };
    if (aside) return letDocumentsGo(found.documents).then(() => found.result);
    state.commits = frames.commits();
    return applyRead(state, named, state.documents === reading, found);
  };
  const last = lastReadOf(state, frames.commits);
  const reads = timedReads(playwright, last, async (aside, drop, stops) => {
    if (closed()) throw new Error("The page reader is closed");
    return unlessBox(held, await readWithin(limit, (late) => read(late, aside), drop, stops));
  });
  return {
    snapshot: (stops) => inTurn(() => reads.agents(stops)),
    ...forgetsInTurn(page, inTurn, last, closing.signal),
    inRead: (use) =>
      inTurn(async () => {
        const [open, shown] = [playwright.current(), state.seen];
        if (closed() || held() || open === undefined || shown === undefined) return undefined;
        const { tab } = await open;
        return byAgent(page, () => use(tab, shown, page, state.found));
      }),
    shownNow: nowOf(last, limit, async (tab) => (await readLabelled(tab, state.seen)).seen),
    aside: asideOf({ inTurn, read: reads.aside, connected: playwright.current, limit }),
    foundPersons: () => state.found.theirs.size > 0,
    boxWaits: held,
    links: () => state.links,
    namedHosts: () => [...named],
    close: async () => {
      closing.abort();
      document.stop();
      await playwright.end();
    },
  };
}
