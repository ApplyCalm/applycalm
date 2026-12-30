// Playwright's connection to a tab, through the relay (ARCHITECTURE §4.2). It is made at the first
// read, and again after anything ended it.
import type { WebContents } from "electron";
import type { Browser, Page } from "playwright-core";
import { boxWaits, onceFree } from "./boxes.ts";
import { childPagesOf, childrenOf } from "./child-tabs.ts";
import { openRelay, relayTabOf } from "./relay.ts";

interface Connection {
  readonly browser: Browser;
  readonly tab: Page;
}

async function connect(
  page: WebContents,
  limit: number,
  application?: number,
): Promise<Connection> {
  const { chromium } = await import("playwright-core");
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

/** What `opening` gives, or nothing when Playwright ran out of its own time to connect. */
export async function unlessLate<A>(opening: Promise<A>): Promise<A | undefined> {
  try {
    return await opening;
  } catch (cause) {
    if (cause instanceof Error && cause.name === "TimeoutError") return undefined;
    throw cause;
  }
}

/** Playwright's connection to `page` through the relay, made within `limit` when first needed. */
export function connectionTo(page: WebContents, limit: number, application?: number) {
  let connection: Promise<Connection> | undefined;
  const forget = () => {
    connection = undefined;
  };
  return {
    /**
     * The connection, made now when there is none, or again after it ended. Nothing when it was not
     * made in time.
     */
    open: () => {
      if (connection !== undefined) return unlessLate(connection);
      const made = connect(page, limit, application);
      connection = made;
      void made.then(({ browser, tab }) => {
        browser.on("disconnected", forget);
        // Playwright gives a page that crashed up for good, so the next read connects anew.
        tab.on("crash", () => void browser.close());
        return undefined;
      }, forget);
      return unlessLate(made);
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

/** Whether a box that waits for the person holds a read of `page`, and what waits until none does. */
export function boxesOn(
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
