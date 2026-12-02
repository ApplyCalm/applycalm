// What the agent reads of a tab: its page as an accessibility tree, each element with a ref
// (ARCHITECTURE §4.2). Playwright connects through the relay, and only on a site that is not
// restricted (layer 5 of §4.4).
import type { WebContents } from "electron";
import { type Browser, chromium, type Page } from "playwright-core";
import { isRestricted } from "./guard/restricted.ts";
import { openRelay, relayTabOf } from "./relay.ts";

export interface Snapshot {
  readonly address: string;
  readonly title: string;
  /** Playwright's tree for an AI, one line per element, each that can be acted on with a ref. */
  readonly tree: string;
}

export type SnapshotResult =
  | { readonly read: Snapshot }
  /** `page_changed`: a frame moved or went while the page was read, so nothing of it is given. */
  | { readonly refused: "restricted_site" | "no_page" | "page_changed" };

export interface PageReader {
  readonly snapshot: () => Promise<SnapshotResult>;
  /** Ends Playwright's connection. The tab stays open, and the person keeps using it. */
  readonly close: () => Promise<void>;
}

// Chromium gives -3, ERR_ABORTED, when a newer navigation replaces one, which is no failure.
const ABORTED = -3;

/**
 * Ends once the tab's page has loaded, failed to, or has its document. Playwright that connects
 * while the first document commits waits on a world the page discarded, as T3 Code found.
 */
function settled(page: WebContents): Promise<void> {
  if (!page.isLoading()) return Promise.resolve();
  return new Promise((resolve) => {
    const failed = (_event: unknown, code: number) => {
      if (code !== ABORTED) done();
    };
    const done = () => {
      page.off("dom-ready", done);
      page.off("did-stop-loading", done);
      page.off("did-fail-load", failed);
      resolve();
    };
    page.on("dom-ready", done);
    page.on("did-stop-loading", done);
    page.on("did-fail-load", failed);
  });
}

interface Connection {
  readonly browser: Browser;
  readonly tab: Page;
}

async function connect(page: WebContents): Promise<Connection> {
  const browser = await chromium.connectOverCDP(await openRelay(relayTabOf(page)));
  const tab = browser.contexts()[0]?.pages()[0];
  if (tab === undefined) {
    await browser.close();
    throw new Error("Playwright saw no page through the relay");
  }
  return { browser, tab };
}

const hostOf = (address: string) => (URL.canParse(address) ? new URL(address).hostname : "");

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
  const frame = await tab.locator(`aria-ref=${ref}`).elementHandle();
  if (frame === null) return undefined;
  try {
    const page = await frame.contentFrame();
    return page === null ? undefined : hostOf(page.url());
  } finally {
    await frame.dispose();
  }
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
async function readOnce(tab: Page): Promise<SnapshotResult | undefined> {
  const frames = framesOf(tab);
  const tree = await withoutRestrictedFrames(await tab.ariaSnapshot({ mode: "ai" }), (ref) =>
    frameSiteOf(tab, ref),
  );
  // The page may have moved to another site while it was read.
  const address = tab.url();
  const after = refusalAt(address);
  if (after !== undefined) return { refused: after };
  if (tree === undefined || framesOf(tab) !== frames) return undefined;
  return { read: { address, title: await tab.title(), tree } };
}

/** Reads until the frames hold still, at most this many times. */
const READS = 3;

async function readStill(tab: Page, left: number): Promise<SnapshotResult> {
  if (left === 0) return { refused: "page_changed" };
  return (await readOnce(tab)) ?? readStill(tab, left - 1);
}

/**
 * Reads `page` for the agent. Playwright connects at the first snapshot of a site that is not
 * restricted, so a restricted site is never touched, and again after anything ends the connection.
 */
export function pageReaderFor(page: WebContents): PageReader {
  let connection: Promise<Connection> | undefined;
  const forget = () => {
    connection = undefined;
  };
  const connected = () => {
    const made = connect(page);
    connection = made;
    void made.then(({ browser }) => browser.on("disconnected", forget), forget);
    return made;
  };
  return {
    snapshot: async () => {
      await settled(page);
      const before = refusalAt(page.getURL());
      if (before !== undefined) return { refused: before };
      const { tab } = await (connection ?? connected());
      return readStill(tab, READS);
    },
    close: async () => {
      const ending = connection;
      connection = undefined;
      if (ending !== undefined) await (await ending).browser.close();
    },
  };
}
