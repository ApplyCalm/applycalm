// Moves the application's tab to a target the agent names (ARCHITECTURE §4.4): the guard decides
// from the reader's last read, and ApplyCalm loads the address it allows. A link is never clicked.
import type { WebContents } from "electron";
import { decideNavigate, type NavigateRefusal, type Target } from "./guard/navigate.ts";
import { type PageReader, refusalAt } from "./snapshot.ts";

/** What the application gives the guard: its job link and the sites the person confirmed. */
export interface Application {
  readonly jobLink: string;
  readonly confirmedHosts: readonly string[];
}

export type NavigateResult =
  | { readonly opened: { readonly address: string; readonly title: string } }
  | { readonly refused: NavigateRefusal }
  /** Chromium's words for why the page did not open, such as for a file that downloads. */
  | { readonly failed: string };

// Chromium gives -3, ERR_ABORTED, to the page this load replaces, which is not this load failing.
// This load's own abort, such as for a file that downloads, rejects loadURL.
const ABORTED = -3;

/** Gives nothing once the tab's next document is parsed, or why its load failed first. */
function nextDocument(page: WebContents) {
  const { promise: settled, resolve: settle } = Promise.withResolvers<string | undefined>();
  const parsed = () => settle(undefined);
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, description, , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) settle(description);
  };
  page.on("dom-ready", parsed);
  page.on("did-fail-load", failed);
  const stop = () => {
    page.off("dom-ready", parsed);
    page.off("did-fail-load", failed);
  };
  return { settled, stop };
}

/**
 * Loads `address` until its document is parsed, and gives nothing then, or why it failed. A page
 * whose pictures never answer never ends loading, so the wait ends at its document.
 */
async function load(page: WebContents, address: string): Promise<string | undefined> {
  const document = nextDocument(page);
  const loaded = page.loadURL(address).then(
    () => undefined,
    (cause: unknown) => String(cause),
  );
  try {
    return await Promise.race([document.settled, loaded]);
  } finally {
    document.stop();
  }
}

/** Opens `target` in `page` when the guard allows it, from what `reader` last read there. */
export async function navigateTab(
  page: WebContents,
  reader: PageReader,
  application: Application,
  target: Target,
): Promise<NavigateResult> {
  const decision = decideNavigate(target, {
    jobLink: application.jobLink,
    links: reader.links(),
    namedHosts: [...reader.namedHosts(), ...application.confirmedHosts],
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  const failed = await load(page, decision.address);
  if (failed !== undefined) return { failed };
  // A link that redirects to a restricted site ends there, which layer 5 does not read or act on.
  if (refusalAt(page.getURL()) === "restricted_site") return { refused: "restricted_site" };
  return { opened: { address: page.getURL(), title: page.getTitle() } };
}
