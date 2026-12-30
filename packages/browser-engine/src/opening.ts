// The addresses ApplyCalm opens in a tab for the person or the agent, told apart from those its page
// goes to by itself, so what the agent's press led to stays held until the person moves on
// (agent-press.ts, ARCHITECTURE §4.4). A change here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";

/** A request of a page, as the session tells of it before it leaves. */
interface Asked {
  readonly id: number;
  readonly url: string;
  /** Chromium's name for what asked. */
  readonly type: string;
}

/** An address that opens in a page by ApplyCalm itself, not by the page. */
interface Opening {
  readonly url: string;
  /** Whether the person gave the tab the address, as another job's link is. */
  readonly persons: boolean;
  /** The request that asks for it, which its site may send on to other addresses. */
  request?: number;
  /** Whether the page before went elsewhere by itself since. */
  left: boolean;
}

const opening = new WeakMap<object, Opening>();
// The openings no call waits for, so the tab tells when one came to nothing.
const unwaited = new WeakSet<Opening>();

const unhashed = (url: string): string => (URL.parse(url)?.href ?? url).split("#", 1)[0] ?? url;

/** Runs `load`, which opens an address in `page`. */
export async function loadsIn<A>(
  page: object,
  to: Pick<Opening, "url" | "persons">,
  load: () => Promise<A>,
): Promise<A> {
  const one = { ...to, left: false };
  opening.set(page, one);
  try {
    return await load();
  } finally {
    if (opening.get(page) === one) opening.delete(page);
  }
}

/**
 * The person opens `url` in `page` by the tab's own controls. What the page before tried is held
 * until the new one shows, as the page can still send while it leaves.
 */
export function personOpens(page: object, url: string): void {
  const one = { url, persons: true, left: false };
  unwaited.add(one);
  opening.set(page, one);
}

/** What opens in `page` now, so a load can tell once something else opens in its place. */
export const openingIn = (page: object): object | undefined => opening.get(page);

/** Whether the person opens an address in `page` now by the tab's own controls. */
export function personOpensNow(page: object): boolean {
  const one = opening.get(page);
  return one !== undefined && unwaited.has(one);
}

/** What the person opened in `page` showed no page, as one its page before asked to stay on. */
export function openedNothing(page: object): void {
  const one = opening.get(page);
  if (one !== undefined && unwaited.has(one)) opening.delete(page);
}

/** Whether ApplyCalm opens an address in `page` now, for the person or the agent. */
export const opensNow = (page: object): boolean => opening.has(page);

/** Whether `sent` asks for the address ApplyCalm opens in `page`, or where its site sent it on. */
export function opensIt(page: object, { id, url, type }: Asked): boolean {
  const one = type === "mainFrame" ? opening.get(page) : undefined;
  if (one === undefined) return false;
  if (one.request === undefined && unhashed(url) === unhashed(one.url)) one.request = id;
  one.left = one.request !== id;
  return !one.left;
}

/** Whether the document `page` now shows is one the person gave the tab, asked once for each. */
export function showsPersons(page: object): boolean {
  const one = opening.get(page);
  opening.delete(page);
  return one?.persons === true && !one.left;
}

/** Tells, from now on, when what the person opened in `page` came to nothing. */
export function followOpenings(page: WebContents): void {
  page.on("did-stop-loading", () => openedNothing(page));
  page.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
    if (isMainFrame) openedNothing(page);
  });
  // A page with changes not yet saved can ask to stay, and the tab then stays on it.
  page.on("will-prevent-unload", () => openedNothing(page));
}

/** The person goes one page back or forward in the history of `page`, where there is one. */
export function personMoves(page: WebContents, by: -1 | 1): void {
  const history = page.navigationHistory;
  if (!history.canGoToOffset(by)) return;
  personOpens(page, history.getEntryAtIndex(history.getActiveIndex() + by).url);
  history.goToOffset(by);
}
