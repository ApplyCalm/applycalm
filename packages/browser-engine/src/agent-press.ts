// What a page sends after the agent pressed a button of it, held until the person lets it go: no
// name or look of a button proves that a press sends nothing (ARCHITECTURE §4.4, layer 3). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).

/** How long a page must send and ask nothing before what it sends is its own again. */
export const QUIET_MS = 5000;
/** How long the hold lasts at most on a page that never stops asking its site for something. */
export const MOST_MS = 15_000;

/** A request of a page, as the session tells of it before it leaves. */
export interface Sent {
  readonly id: number;
  readonly method: string;
  readonly url: string;
  /** Chromium's name for what asked, such as "xhr", "ping" or "mainFrame". */
  readonly type: string;
  /** Whether the person's own press may have sent it. */
  readonly pressed?: boolean;
}

/** What the agent pressed. */
export interface PressKind {
  /** The address the button's form goes to with its fields in it, when it sends one by GET. */
  readonly submitsTo?: string | undefined;
  /** The button answers a question, so the page may save the answer as it saved the others. */
  readonly answers?: boolean;
}

interface Press extends PressKind {
  /** The page whose button the agent pressed. */
  readonly page: object;
  readonly from: number;
  /** The person has not answered an earlier try of the page, so the hold lasts until they do. */
  readonly lasts: boolean;
  /** When the page last asked for something or had an answer. */
  last: number;
  /** Whether the page tried to send something, which it may try again at any later time. */
  tried: boolean;
  readonly running: Set<number>;
}

const presses = new WeakMap<object, Press>();
// The presses that may still count, for a request no page owns, as one of a service worker.
const live = new Set<Press>();
// Which presses each request may belong to, until the request ends.
const runs = new Map<number, readonly Press[]>();
// The addresses each page saved to by itself, as a form that keeps each field as it is filled does.
const saves = new WeakMap<object, Set<string>>();
// The addresses each page was stopped from sending to, which are never such a save.
const stopped = new WeakMap<object, Set<string>>();

/** `page` tried at `at` to send something and was stopped, so whatever it sends later is held too. */
export function pressTried(page: object, at: number): void {
  const press = pressOn(page, at) ? presses.get(page) : undefined;
  if (press !== undefined) press.tried = true;
}

/** Whether what `page` sends at `at` may come of the agent's press. */
export function pressOn(page: object, at: number): boolean {
  const press = presses.get(page);
  if (press === undefined) return false;
  if (press.tried || press.lasts) return true;
  const busy = press.running.size > 0 || at - press.last <= QUIET_MS;
  if (busy && at - press.from <= MOST_MS) return true;
  presses.delete(page);
  return false;
}

/**
 * Whether `page` sends nothing more by itself for the agent's press: the press no longer counts,
 * the page tried and was stopped, or it asked nothing for `quiet` ms when that is given.
 */
export function pressSettled(page: object, at: number, quiet?: number): boolean {
  if (!pressOn(page, at)) return true;
  const press = presses.get(page);
  if (press === undefined || press.tried) return true;
  if (quiet === undefined) return press.lasts;
  return press.running.size === 0 && at - press.last >= quiet;
}

/** The agent acts on `page` again, which ends the hold of an answer it pressed before. */
export function answerOver(page: object): void {
  const press = presses.get(page);
  if (press?.answers === true && !press.tried && !press.lasts) presses.delete(page);
}

/** The presses that count at `at`. One is over once the person acts in the page it was in. */
function pressesOn(at: number): readonly Press[] {
  for (const press of live)
    if (!pressOn(press.page, at) || presses.get(press.page) !== press) live.delete(press);
  return [...live];
}

/** The pages with a press of the agent's that counts at `at`. */
export const pressedPages = (at: number): readonly object[] =>
  pressesOn(at).map(({ page }) => page);

/** The page whose button the agent pressed for what `page` sends now, if it pressed one. */
export const pressedFor = (page: object): object | undefined => presses.get(page)?.page;

/** Whether `page` was stopped from sending and the person has not acted there since. */
function stands(page: object): boolean {
  const press = presses.get(page);
  return press !== undefined && (press.tried || press.lasts);
}

/**
 * The agent presses a button of `page` at `at`, before the page hears of it. The scripts of
 * `page` can run those of the pages `reached`, so what they send may come of the press too.
 */
export function agentPressed(
  page: object,
  at: number,
  kind: PressKind = {},
  reached: readonly object[] = [],
): void {
  const now = { page, from: at, last: at, tried: false, running: new Set<number>() };
  const press = { ...kind, ...now, lasts: stands(page) };
  presses.set(page, press);
  // A page with an unanswered try of its own keeps a hold that lasts, and lends this one none.
  for (const each of reached) presses.set(each, stands(each) ? { ...press, lasts: true } : press);
  live.add(press);
}

/** Gives `opened`, a page that `opener` opened, the agent's press in `opener`, if there is one. */
export function pressCarried(opener: object, opened: object): void {
  const press = presses.get(opener);
  if (press !== undefined) presses.set(opened, press);
}

/** The person pressed in `page`, or let go what it holds, so what it sends now is theirs. */
export function personActs(page: object): void {
  presses.delete(page);
}

/** The agent has `page` again at `at`, whose last try to send was stopped: the next is held too. */
export function pressRenewed(page: object, at: number): void {
  if (!stands(page)) return;
  presses.delete(page);
  agentPressed(page, at);
}

// The pages that talk to their own site over a socket, whose words show as no request.
const talking = new WeakSet<object>();

/** `page` shows another document, which saved nothing yet and opened no socket. */
export function pageLeft(page: object): void {
  saves.delete(page);
  talking.delete(page);
}

// The last two names of a host, so "live.orchard-lane.example" is of "www.orchard-lane.example".
// Two sites that share a last name such as "co.uk" count as one, which only holds the agent back.
const nearSite = (url: string) => URL.parse(url)?.hostname.split(".").slice(-2).join(".");

/** `page` opens a socket to `url` from its frame at `frame`. A help desk's own is no concern. */
export function noteSocket(page: object, url: string, frame: string): void {
  if (nearSite(url) === nearSite(frame)) talking.add(page);
}

/** Whether what `page` tells its site may show as no request, so that nothing can hold it. */
export const talksBySocket = (page: object): boolean => talking.has(page);

const READS = new Set(["GET", "HEAD", "OPTIONS"]);
const NAVIGATIONS = new Set(["mainFrame", "subFrame", "object"]);
// Requests a page hears no answer to, so it goes on without them.
const REPORTS = new Set(["ping", "cspReport"]);
// Services that count visits and errors. Their requests are stopped, not let through, so a host
// that stands here wrongly still gets nothing.
const COUNTERS = [
  "amplitude.com",
  "analytics.google.com",
  "analytics.tiktok.com",
  "bat.bing.com",
  "clarity.ms",
  "cloudflareinsights.com",
  "doubleclick.net",
  "fullstory.com",
  "google-analytics.com",
  "googletagmanager.com",
  "heapanalytics.com",
  "hotjar.com",
  "hotjar.io",
  "mixpanel.com",
  "nr-data.net",
  "px.ads.linkedin.com",
  "segment.com",
  "segment.io",
  "sentry.io",
];
// Datadog's hosts have a name of their own for each region, as browser-intake-us5-datadoghq.com.
const DATADOG = /^browser-intake-(?:[a-z0-9]+-)?datadoghq\.(?:com|eu)$/;

/** Whether `url` goes to a service that counts visits or errors. */
function counts(url: string): boolean {
  const host = URL.parse(url)?.hostname ?? "";
  return DATADOG.test(host) || COUNTERS.some((one) => host === one || host.endsWith(`.${one}`));
}

/** Whether `sent` is the form of `submitsTo`, whose fields go in its address. */
function carriesFields({ url, type }: Sent, submitsTo: string | undefined): boolean {
  const [to, form] = [URL.parse(url), URL.parse(submitsTo ?? "")];
  if (to === null || form === null || !NAVIGATIONS.has(type) || to.search === "") return false;
  return to.origin === form.origin && to.pathname === form.pathname;
}

const sends = ({ method }: Sent): boolean => !READS.has(method.toUpperCase());
const reports = ({ type, url }: Sent): boolean => REPORTS.has(type) || counts(url);

/** The pages of `on` wait for the request `id` from `at`, so they may send once it ends. */
function waitFor(id: number, at: number, on: readonly Press[]): void {
  runs.set(id, on);
  for (const press of on) {
    press.last = at;
    press.running.add(id);
  }
}

/**
 * Whether the request `sent` of `page` goes on, is stopped without a word, or waits for the person.
 */
export function weighSent(page: object, sent: Sent, at: number): "pass" | "drop" | "hold" {
  const press = pressOn(page, at) ? presses.get(page) : undefined;
  const saved = saves.get(page) ?? new Set();
  if (press === undefined) {
    const own = sent.pressed !== true && stopped.get(page)?.has(sent.url) !== true;
    if (sends(sent) && own) saves.set(page, saved.add(sent.url));
    return "pass";
  }
  if (sends(sent) && reports(sent)) return "drop";
  const saving = (press.answers === true || press.page !== page) && saved.has(sent.url);
  if (saving || !(sends(sent) || carriesFields(sent, press.submitsTo))) {
    waitFor(sent.id, at, [press]);
    return "pass";
  }
  press.tried = true;
  stopped.set(page, (stopped.get(page) ?? new Set()).add(sent.url));
  return "hold";
}

/**
 * What happens to a request no page owns, as one of a service worker. While a press counts it may
 * be the pressed page's own. No tab can show one that would wait, so it is stopped and counts as a
 * try of each such page.
 */
export function weighNobodys(sent: Sent, at: number): "pass" | "drop" | "hold" {
  const on = pressesOn(at);
  if (on.length === 0) return "pass";
  if (!sends(sent)) {
    waitFor(sent.id, at, on);
    return "pass";
  }
  if (reports(sent)) return "drop";
  for (const press of on) press.tried = true;
  return "hold";
}

/** The request `id` ended at `at`, so its page may now go on to send. */
export function requestOver(id: number, at: number): void {
  for (const press of runs.get(id) ?? []) {
    press.running.delete(id);
    press.last = at;
  }
  runs.delete(id);
}
