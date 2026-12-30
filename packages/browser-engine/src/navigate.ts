// Moves the application's tab to a target the agent names (ARCHITECTURE §4.4): the guard decides
// from the reader's last read, and ApplyCalm loads the address it allows. A link is never clicked.
import type { WebContents } from "electron";
import { agentUses, byAgent } from "./box-owner.ts";
import { boxWaits } from "./boxes.ts";
import { beforeFirstPage } from "./first-page.ts";
import {
  decideNavigate,
  type Filling,
  type NavigateRefusal,
  type Target,
} from "./guard/navigate.ts";
import { keptOff } from "./guard/managed.ts";
import { lookupFailure, onPublicWeb, type Resolve } from "./guard/public.ts";
import { loadsIn, openingIn } from "./opening.ts";
import { ownMove } from "./own-move.ts";
import { openedNoPage, opensPage } from "./page-owners.ts";
import { agentMoves } from "./presses.ts";
import { resolverOf } from "./resolver.ts";
import type { PageReader } from "./snapshot.ts";
import { onLoadWithoutDocument } from "./stopped.ts";

export type NavigateResult =
  | { readonly opened: { readonly address: string; readonly title: string } }
  /**
   * `download`: the address answered with a file, which the tab saves where it places it (§4.5).
   * `page_asks_to_stay`: the page asked to stay from `beforeunload`, and the tab stays on it.
   * `page_box`: a box the person has yet to answer holds the page, so nothing opened.
   * `persons_tab`: the tab is the person's, so nothing opened (ARCHITECTURE §4.3).
   * `not_public`: the address, or the page it led to, is on this computer or the person's own
   * network, off the public web, or a host whose lookup failed answered on the way, which ApplyCalm
   * cannot check (§4.4). The agent gets no word of such a page.
   */
  | {
      readonly refused:
        | NavigateRefusal
        | "download"
        | "page_asks_to_stay"
        | "page_box"
        | "persons_tab"
        | "not_public";
    }
  /** Chromium's words for why the page did not open, such as ERR_NAME_NOT_RESOLVED. */
  | { readonly failed: string };

// Chromium gives -3, ERR_ABORTED, to the document a load replaces as it stops it.
const ABORTED = -3;
const NOT_FOUND = "ERR_NAME_NOT_RESOLVED";

/** How long the tab waits for a page's document before it stops the load (Questions 29). */
export const LOAD_LIMIT_MS = 30_000;

type Ended =
  | { readonly parsed: true }
  | { readonly failed: string }
  | { readonly refused: "download" | "page_asks_to_stay" };

/**
 * Follows the tab from the load that starts next until the document it commits is parsed, or the
 * load fails. The page before keeps loading, and may be parsed, until then, and its events settle
 * Electron's loadURL, so only the tab's events after the start count.
 */
function followLoad(page: WebContents, address: string) {
  const { promise: ended, resolve: end } = Promise.withResolvers<Ended>();
  let started = false;
  let committed = false;
  let replaced = false;
  // A newer load before the commit is followed in this one's place. After the commit, the page's
  // own script may try another address, and the document committed is still the one opened.
  const start = (details: { isMainFrame: boolean; isSameDocument: boolean; url: string }) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    replaced = started && details.url !== address;
    started = true;
  };
  const commit = () => {
    committed = started;
  };
  const parsed = () => {
    if (committed) end({ parsed: true });
  };
  const failed = (...failure: [unknown, number, string, string, boolean]) => {
    const [, code, description, , isMainFrame] = failure;
    if (started && isMainFrame && code !== ABORTED) end({ failed: description });
  };
  const stopped = () => {
    if (started) end(committed ? { parsed: true } : { failed: "ERR_FAILED" });
  };
  // After the commit, a stopped move of the page's own leaves the document committed. Chromium may
  // have stopped parsing it as the move started, and then no dom-ready comes.
  const noDocument = (why: "stopped" | "download") => {
    if (!started) return;
    if (committed) end({ parsed: true });
    else end(why === "download" ? { refused: why } : { failed: "ERR_ABORTED" });
  };
  const unfollow = onLoadWithoutDocument(page, noDocument);
  page.on("did-start-navigation", start);
  page.on("did-navigate", commit);
  page.on("dom-ready", parsed);
  page.on("did-fail-load", failed);
  page.on("did-stop-loading", stopped);
  const stop = () => {
    page.off("did-start-navigation", start);
    page.off("did-navigate", commit);
    page.off("dom-ready", parsed);
    page.off("did-fail-load", failed);
    page.off("did-stop-loading", stopped);
    unfollow();
  };
  // Whether the load of `address` is still on its way, with none started in its place.
  const pending = () => !committed && !replaced;
  return { ended, end, committed: () => committed, pending, stop };
}

/**
 * Loads `address` until its document is parsed. A page whose pictures never answer never ends
 * loading, so the wait ends at its document. At `limit`, the tab stops the load and keeps what
 * it committed, as a server that never answers, or answers 204 while a page loads, sends no event.
 */
async function load(
  page: WebContents,
  address: string,
  limit: number,
  stops?: AbortSignal,
): Promise<Ended> {
  const loading = followLoad(page, address);
  const own = openingIn(page);
  // A page the person opened meanwhile is theirs, so only the load this began is stopped.
  const stopOwn = () => {
    const now = openingIn(page);
    // A tab closed while it loaded has nothing to stop, and its WebContents throws on any call.
    if ((now === undefined || now === own) && !page.isDestroyed()) page.stop();
  };
  const left = () => {
    const pending = loading.pending();
    loading.end({ failed: "ERR_ABORTED" });
    if (pending) stopOwn();
  };
  stops?.addEventListener("abort", left, { once: true });
  // A page with changes not yet saved asks to stay, and the load never starts.
  const asksToStay = () => {
    if (!loading.committed()) loading.end({ refused: "page_asks_to_stay" });
  };
  page.on("will-prevent-unload", asksToStay);
  const timer = setTimeout(() => {
    loading.end(loading.committed() ? { parsed: true } : { failed: "ERR_TIMED_OUT" });
    stopOwn();
  }, limit);
  try {
    opensPage(page, address, "agent");
    // Electron marks loadURL's promise as handled. The tab's events tell how the load ended.
    void page.loadURL(address);
    return await loading.ended;
  } finally {
    clearTimeout(timer);
    stops?.removeEventListener("abort", left);
    page.off("will-prevent-unload", asksToStay);
    openedNoPage(page);
    loading.stop();
  }
}

/** The failure a lookup gave, as a load gives it, which any other error is not. */
function failedLookup(cause: unknown): { readonly failed: string } {
  const failed = lookupFailure(cause);
  if (failed === undefined) throw cause;
  return { failed };
}

/**
 * Whether `address` is on the public web, or the failure its host's lookup gave, as a load gives
 * it. A lookup still unanswered at `limit` milliseconds fails as a load still unanswered does.
 */
export async function publicOrFailed(
  address: string,
  resolve: Resolve,
  limit: number,
): Promise<boolean | { readonly failed: string }> {
  const { promise: late, resolve: expire } = Promise.withResolvers<{ readonly failed: string }>();
  const timer = setTimeout(() => expire({ failed: "ERR_TIMED_OUT" }), limit);
  try {
    return await Promise.race([onPublicWeb(address, resolve).catch(failedLookup), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether an address is on the public web, or the failure its host's lookup gave. */
type Judged = boolean | { readonly failed: string };

/** Whether every one of `addresses` is on the public web, or the failure a lookup gave. */
export async function everyOnWeb(
  addresses: readonly string[],
  resolve: Resolve,
  limit: number,
): Promise<Judged> {
  const judged = await Promise.all(addresses.map((one) => publicOrFailed(one, resolve, limit)));
  if (judged.includes(false)) return false;
  // A lookup that failed otherwise than finding no such name may be anywhere, so it decides.
  const failures = judged.filter(
    (one): one is { readonly failed: string } => one !== true && one !== false,
  );
  return failures.find(({ failed }) => failed !== NOT_FOUND) ?? failures[0] ?? true;
}

// Chromium fails a load at its 20th redirect, and a page's script may send the tab on without end,
// so a move notes the first 100 times the tab is sent on, room for several such chains, and the
// first 100 loads that fail, the last send's among them, and past either fails as a load
// redirected too often does.
const MOST_SENT = 100;

/** A move of the main frame, which a listener may stop, as the tab stops a scheme it never opens. */
export interface Sent {
  readonly url: string;
  readonly isMainFrame: boolean;
  readonly defaultPrevented: boolean;
  /** Whether a redirect of the request sent the tab there, as Chromium's own move to https does. */
  readonly redirect: boolean;
}

/** An address a load of the main frame failed at, and Chromium's name for why. */
export interface Failed {
  readonly url: string;
  readonly why: string;
  readonly afterLimit: boolean;
}

const times = (list: readonly string[], url: string) => list.filter((one) => one === url).length;

/**
 * Whether the tab, sent to `one`, was redirected straight on to its https address, as Chromium
 * does itself. A page's own script, or a send between the two, makes it no such move.
 */
function upgraded(one: Sent, next: Sent | undefined): boolean {
  if (next === undefined || !next.redirect || next.defaultPrevented) return false;
  if (one.defaultPrevented || !one.url.startsWith("http:")) return false;
  const secure = new URL(one.url);
  secure.protocol = "https:";
  return secure.href === next.url;
}

/** The http addresses of `sent` the tab was redirected on from to their https address. */
const upgradesOf = (sent: readonly Sent[]) =>
  sent.filter((one, at) => upgraded(one, sent[at + 1])).map(({ url }) => url);

/**
 * Those of `addresses` that `proxyOf` takes to their host itself, through no proxy. A proxy script
 * may never answer, so one still unanswered at `limit` milliseconds is a proxy's, and was asked.
 */
export async function directOf(
  proxyOf: (url: string) => Promise<string>,
  addresses: readonly string[],
  limit: number,
) {
  const { promise: late, resolve: expire } = Promise.withResolvers<string>();
  const timer = setTimeout(() => expire("UNANSWERED"), limit);
  try {
    const ways = await Promise.all(addresses.map((one) => Promise.race([proxyOf(one), late])));
    return new Set(addresses.filter((_, at) => ways[at] === "DIRECT"));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The addresses a move's loads failed at as their name did not resolve, a dead link (Question 77),
 * and those that answered, by sending the tab on, a page or a file, as one a load failed at
 * otherwise did, from each address the tab was `sent` to and each that a load `failed` at. Of the
 * http addresses sent on to their https address, those in `direct` asked nothing.
 */
export function addressesOf(
  sent: readonly Sent[],
  failed: readonly Failed[],
  direct: ReadonlySet<string> = new Set(),
) {
  const dead = failed.filter(({ why }) => why === NOT_FOUND);
  // Once a send went unrecorded, its failure can no longer be matched to a recorded request.
  const unanswered = dead.filter((one) => !one.afterLimit).map(({ url }) => url);
  // Chromium sends an http address of a name it opens only by https on itself, before any lookup,
  // and a site a proxy takes may send the tab there by its own answer (council of off-web-ends).
  const tried = sent
    .filter(
      (one, at) => !one.defaultPrevented && !(direct.has(one.url) && upgraded(one, sent[at + 1])),
    )
    .map(({ url }) => url);
  // Each time the tab is sent to an address is one request there, so one sent to more often than a
  // load failed there as no lookup finds it answered at least once.
  const reached = [
    ...tried.filter((url) => times(tried, url) > times(unanswered, url)),
    ...failed.filter(({ why }) => why !== NOT_FOUND).map(({ url }) => url),
  ];
  return { failed: [...new Set(dead.map(({ url }) => url))], reached: [...new Set(reached)] };
}

/**
 * Where the tab is sent once a load of `page` at `address` starts from now: that address, each
 * page a redirect or the page's own script sends it to, less any a listener stopped, and each
 * address a load of it failed at, the first `MOST_SENT` of each, and whether there were more.
 */
function sentOn(page: WebContents, address: string) {
  // The move's own load is a request too, though the tab hears of no send to it, once it starts:
  // a page that asks to stay keeps the tab from asking anything.
  const own: Sent = {
    url: new URL(address).href,
    isMainFrame: true,
    defaultPrevented: false,
    redirect: false,
  };
  const sent: Sent[] = [];
  const failed: Failed[] = [];
  // An earlier load's events may still come before the move's own load starts.
  let started = false;
  let over = false;
  const note = <T>(list: T[], one: T) => {
    if (list.length < MOST_SENT) list.push(one);
    else over = true;
  };
  const start = (details: { readonly isMainFrame: boolean; readonly isSameDocument: boolean }) => {
    if (details.isMainFrame && !details.isSameDocument) started = true;
  };
  let managed = false;
  const agents = ownMove(page);
  type Moving = Omit<Sent, "redirect"> & { readonly preventDefault: () => void };
  const send = (redirect: boolean) => (details: Moving) => {
    if (!started || !details.isMainFrame) return;
    // Such a site is not even asked for its page, unless the person took the tab there.
    if (agents.goesOn(redirect) && keptOff(details.url)) {
      managed = true;
      details.preventDefault();
    }
    const { url, isMainFrame, defaultPrevented } = details;
    note(sent, { url, isMainFrame, defaultPrevented, redirect });
  };
  const sentByPage = send(false);
  const sentByRedirect = send(true);
  // The document the load replaces fails as it is stopped, which is no page the tab was sent to.
  const fail = (...failure: [unknown, number, string, string, boolean]) => {
    if (started && failure[4] && failure[1] !== ABORTED) {
      note(failed, { url: failure[3], why: failure[2], afterLimit: over });
    }
  };
  page.on("did-start-navigation", start);
  page.on("will-frame-navigate", sentByPage);
  page.on("will-redirect", sentByRedirect);
  page.on("did-fail-load", fail);
  return {
    // Asked once the load ended, when every listener has seen each move.
    addresses: () => ({ over, sent: started ? [own, ...sent] : sent, failed }),
    /** Whether an address on the way was on a site an organisation keeps the agent off. */
    managed: () => managed,
    stop: () => {
      agents.stop();
      page.off("did-start-navigation", start);
      page.off("will-frame-navigate", sentByPage);
      page.off("will-redirect", sentByRedirect);
      page.off("did-fail-load", fail);
    },
  };
}

/** The HTTP and HTTPS addresses must use the same DNS answer, fresh for this move. */
function oncePerHost(resolve: Resolve): Resolve {
  const asked = new Map<string, ReturnType<Resolve>>();
  return (host) => {
    const known = asked.get(host);
    if (known !== undefined) return known;
    const answer = resolve(host);
    asked.set(host, answer);
    return answer;
  };
}

export async function afterLoad(
  result: NavigateResult,
  { sent, failed, over }: { sent: readonly Sent[]; failed: readonly Failed[]; over: boolean },
  { proxyOf, resolve }: { proxyOf: (url: string) => Promise<string>; resolve: Resolve },
  limit: number,
): Promise<NavigateResult> {
  // Waiting for the proxy before DNS would allow four 30 s waits, all of Codex's tool timeout.
  // Start both now. Only the proxy decision can rule out an apparent HTTP request.
  const lookup = oncePerHost(resolve);
  const noted = addressesOf(sent, failed);
  const opened = "opened" in result && !over ? [result.opened.address] : [];
  const possible = [...new Set([...noted.reached, ...opened])];
  const [direct, failedAt, answers] = await Promise.all([
    directOf(proxyOf, upgradesOf(sent), limit),
    everyOnWeb(noted.failed, lookup, limit),
    Promise.all(
      possible.map(async (url) => ({ url, public: await publicOrFailed(url, lookup, limit) })),
    ),
  ]);
  const reached = direct.size === 0 ? noted.reached : addressesOf(sent, failed, direct).reached;
  const required = new Set([...reached, ...opened]);
  const answered = answers.every((answer) => !required.has(answer.url) || answer.public === true);
  return movedTo(result, over, failedAt, answered);
}

/**
 * What the agent hears of a move whose load ended as `result`, sent on past `MOST_SENT` times when
 * `over`, from the addresses a load of it failed at, `failedAt`, and those it reached, `reached`.
 */
export function movedTo(
  result: NavigateResult,
  over: boolean,
  failedAt: Judged,
  reached: Judged,
): NavigateResult {
  if (failedAt === false || reached === false) return { refused: "not_public" };
  // A host that answered though no lookup finds it is one ApplyCalm could not check (Question 87),
  // as is one whose lookup failed another way, as offline, and one a load failed at as no lookup
  // finds it is a dead link (Question 77).
  if (reached !== true || (failedAt !== true && failedAt.failed !== NOT_FOUND))
    return { refused: "not_public" };
  if (over) return { failed: "ERR_TOO_MANY_REDIRECTS" };
  return failedAt === true ? result : failedAt;
}

// The job whose link each tab opened last.
const jobIn = new WeakMap<WebContents, string>();

/** What one move of a turn keeps to, past the guard's own rules. */
export interface MoveScope {
  /** Throws once the move may load nothing, as when its turn has ended or the tab is the person's. */
  readonly mayMove: () => void;
  /** Aborted once the turn ends or the person takes the tab, after which no load is followed. */
  readonly stops?: AbortSignal;
  /** While the agent fills, the site it keeps to (§4.4). */
  readonly filling?: Filling;
}

/** `navigateTab` with a load that ends at `limit` milliseconds, which tests set short, in `scope`. */
export function navigateWithin(limit: number, scope?: MoveScope) {
  // A move takes its turn with the reads and acts, so it decides from the latest read and no act
  // runs while the tab leaves the page. It asks and decides again once its host is looked up, as
  // no await stands between that and the load.
  return (page: WebContents, reader: PageReader, jobLink: string, target: Target) =>
    reader.inTurn(async (): Promise<NavigateResult> => {
      scope?.mayMove();
      const filling = scope?.filling;
      const decide = () =>
        decideNavigate(target, {
          jobLink,
          links: reader.links(),
          namedHosts: reader.namedHosts(),
          ...(filling === undefined ? {} : { filling }),
        });
      const first = decide();
      if (first.verdict === "refuse") return { refused: first.reason };
      // The tab may close during the move, and its session outlives it.
      const { session } = page;
      const resolve = resolverOf(session);
      const named = await publicOrFailed(first.address, resolve, limit);
      if (named !== true) return named === false ? { refused: "not_public" } : named;
      scope?.mayMove();
      const ready = beforeFirstPage(page, limit);
      if (ready) {
        const failure = await ready;
        if (failure) return failure;
      }
      // The turn may have ended, the tab gone to the person, or the page and its links gone, while
      // the host was looked up. Links go between reads and never change, so the address is the same.
      scope?.mayMove();
      const decision = decide();
      if (decision.verdict === "refuse") return { refused: decision.reason };
      // A page held by a box cannot leave, and would be lost with the load stopped at its limit.
      if (boxWaits(page)) return { refused: "page_box" };
      const sent = sentOn(page, first.address);
      // A page the agent opens may send the form of a tab its site opened, which needs a new press.
      // The link of another job than the tab's last is one the person just gave.
      const job = target.kind === "job-link";
      const persons = job && filling === undefined && jobIn.get(page) !== jobLink;
      const to = { url: first.address, persons };
      const opens = () => {
        agentUses(page);
        return loadsIn(page, to, () => load(page, first.address, limit, scope?.stops));
      };
      const ended = await agentMoves(page, () => byAgent(page, opens)).finally(sent.stop);
      // The page the tab shows by now may be one the person opened.
      if (scope?.stops?.aborted) scope.mayMove();
      if (job && "parsed" in ended) jobIn.set(page, jobLink);
      // The address may send the tab on to a page off the public web, which the person sees alone,
      // and the agent hears nothing of how the load there ended. It hears of the page judged, and
      // its next read judges any page that came after.
      const result: NavigateResult =
        "parsed" in ended ? { opened: { address: page.getURL(), title: page.getTitle() } } : ended;
      const told = await afterLoad(
        result,
        sent.addresses(),
        { resolve, proxyOf: (url) => session.resolveProxy(url) },
        limit,
      );
      // A page off the public web on the way still ends the turn.
      if ("refused" in told && told.refused === "not_public") return told;
      // The person may have opened one meanwhile, which the agent hears no title of.
      const onManaged = "opened" in told && keptOff(told.opened.address);
      return sent.managed() || onManaged ? { refused: "managed_site" } : told;
    });
}

/**
 * Opens `target` in `page` when the guard allows it, from the application's job link and what
 * `reader` read there. The sites the person confirms join the named hosts with "Confirm site".
 */
export const navigateTab = navigateWithin(LOAD_LIMIT_MS);
