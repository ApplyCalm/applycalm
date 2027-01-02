// What a page sends after the agent pressed a button of it, held until the person lets it go: no
// name or look of a button proves that a press sends nothing (ARCHITECTURE §4.4, layer 3). A
// change here is the owner's to read line by line (AGENTS.md, rule 28).

import type { Body, Field } from "./fields.ts";
import { carries, givesAlone, longOf, mentions, shapeOf } from "./given.ts";
import { siteOf as webSiteOf } from "./guard/site.ts";
import { opensIt, showsPersons } from "./opening.ts";
import type { FormAnswers } from "./pressed-form.ts";

/** How long a page must send and ask nothing before what it sends is its own again. */
export const QUIET_MS = 5000;
/** How long the hold lasts at most on a page that never stops asking its site for something. */
export const MOST_MS = 15_000;
// How long a page has asked for nothing before the agent's next act ends the hold of an answer, as
// it hears of a request a moment after the request ends.
const ANSWERED_MS = 250;

/** A request of a page, as the session tells of it before it leaves. */
export interface Sent {
  readonly id: number;
  readonly method: string;
  readonly url: string;
  /** Chromium's name for what asked, such as "xhr", "ping" or "mainFrame". */
  readonly type: string;
  /** Whether the person's own press may have sent it. */
  readonly pressed?: boolean;
  readonly body?: Body | undefined;
}

/** The form of a button, as the page showed it when the agent pressed the button. */
export interface PressedForm {
  /** The names of the fields its page may send in an address. */
  readonly names: readonly string[];
  /** Where the browser itself takes the form with its fields in the address, if it does. */
  readonly to?: string | undefined;
  /** The field the browser adds to the form for the button itself, if it has a name. */
  readonly button?: Field | undefined;
}

/** What the agent pressed. */
export interface PressKind {
  /** The button's form, or null when the page kept it from being read. */
  readonly form?: PressedForm | null;
  /** The button answers a question, so the page may save the answer as it saved the others. */
  readonly answers?: boolean;
  /** An answer picked in a list, whose next step may send for what the step before it asked. */
  readonly picks?: boolean;
  /**
   * What the page's fields held when the agent gave it a file, or null when that was not read. The
   * page may send the file on, so only a request that carries its form waits.
   */
  readonly file?: FormAnswers | null;
  /**
   * `file` is what the one form the agent types in holds, and the page got no file. What another
   * page its scripts reach sends then waits only when it carries that form.
   */
  readonly typed?: boolean;
  /**
   * What the page holds beside the answer the agent gives now. An address that took an answer typed
   * may take this one too, but nothing with any of these. While they are unread it takes nothing.
   */
  readonly answered?: FormAnswers | null | undefined;
  /**
   * What the field answers that the agent leaves before an act of another kind. Of all a page sends
   * then, only what is shown to be that answer alone, with nothing of `file`, passes.
   */
  readonly leaves?: string | undefined;
  /**
   * When the typing began that this step goes on with. What the page asked since counts for this step
   * too, as its form can have missed an answer then, so that nothing was held.
   */
  readonly since?: number | undefined;
}

interface Press extends PressKind {
  /** The page whose button the agent pressed. */
  readonly page: object;
  readonly from: number;
  /** When a page it counts in last asked for something or had an answer. */
  last: number;
  /** Whether something it led to was stopped, so its page shows nothing more of it. */
  stopped: boolean;
  /** Where the person just let the page send, which it may go on with for a while. */
  goesOn?: string | undefined;
  readonly running: Set<number>;
}

/** A press as it counts in one page: the one pressed, or one its scripts reach. */
interface Count {
  readonly press: Press;
  /** The person has not answered an earlier try of the page, so the hold lasts until they do. */
  readonly lasts: boolean;
  /** Whether the page tried to send something since, which it may try again at any later time. */
  tried: boolean;
}

// The pages in which a press may still count, also for a request no page owns, as a worker's.
const countOf = new Map<object, Count>();
// The pages that closed since, which the person can no longer act in.
const gone = new Set<object>();
// Where each page was stopped from sending, until the person acts there. A page or a worker can keep
// what it could not send, and try again from the next page the tab shows.
const owed = new Map<object, Set<string>>();
// Which presses each request may belong to, until the request ends.
const runs = new Map<number, readonly Press[]>();
// What each page asked by itself and when, until the request ends.
const asked = new Map<number, { readonly page: object; readonly at: number }>();
// The addresses each page saved to by itself, as a form that keeps each field as it is filled does.
const saves = new WeakMap<object, Set<string>>();
/** How the requests an address took were built, and the long values they held (given.ts). */
interface Taken {
  readonly shapes: Set<string>;
  readonly longs: Set<string>;
}
// The addresses that took something as the agent typed the last answer a form requires, or left one
// it typed. They may take the whole form too, so what carries it still waits there.
const heard = new WeakMap<object, Map<string, Taken>>();
// The addresses each page was ever stopped from sending to, which are never such a save.
const stopped = new WeakMap<object, Set<string>>();
// The pages with a list the agent opens, until its next act. An address first used then may only
// load the list's options, so it is no save, and a send there after a pick waits.
const listing = new WeakSet<object>();
// When the person last let go what each page held. What it sends just after is no such save either.
const letGo = new WeakMap<object, number>();

/** Whether `sent`, which `press` led `page` to send, is a save, as the page made there before. */
function saving(press: Press, page: object, sent: Sent): boolean {
  if (press.answers !== true) return false;
  if (saves.get(page)?.has(sent.url) === true) return true;
  // Only the page the agent answers in was read, and none of the others its scripts reach.
  return press.page === page && takesOne(page, sent, press.answered);
}

/**
 * Whether `sent` is shown to carry one answer and none of those `answered` before, to an address
 * that took one typed: it has a single field, or is built as the request that took that one, and
 * each long value in it came there before.
 */
function takesOne(page: object, sent: Sent, answered: PressKind["answered"]): boolean {
  const taken = heard.get(page)?.get(sent.url);
  const shape = shapeOf(sent);
  if (taken === undefined || shape === undefined || !answered) return false;
  if (shape !== "one" && !taken.shapes.has(shape)) return false;
  if (!longOf(sent).every((one) => taken.longs.has(one))) return false;
  return !carries(sent, answered) && !mentions(sent, answered.values);
}

/** Whether an address took an answer the agent typed in `page`, and may take the next. */
export const keepsTyped = (page: object): boolean => (heard.get(page)?.size ?? 0) > 0;

const noted = (one: string, set: Set<string> = new Set()): Set<string> => set.add(one);

/** `page` was stopped from sending to `url`, so whatever it sends later is held too. */
function stopIn(page: object, url: string): void {
  const count = countOf.get(page);
  if (count !== undefined) {
    count.tried = true;
    count.press.stopped = true;
  }
  owed.set(page, noted(url, owed.get(page)));
  stopped.set(page, noted(url, stopped.get(page)));
  saves.get(page)?.delete(url);
  heard.get(page)?.delete(url);
}

/** The page pressed for what `page` sends, or `page` itself once an older try of its own waits. */
function pressedIn(page: object): object {
  const count = countOf.get(page);
  if (count === undefined || count.lasts) return page;
  return countOf.get(count.press.page)?.press === count.press ? count.press.page : page;
}

/** `page` tried at `at` to send to `url` and was stopped. The page the agent pressed tried it too. */
export function pressTried(page: object, at: number, url: string): void {
  if (!pressOn(page, at)) return;
  const pressed = countOf.get(pressedIn(page));
  if (pressed !== undefined) pressed.tried = true;
  stopIn(page, url);
}

/** Whether what `page` sends at `at` may come of the agent's press. */
export function pressOn(page: object, at: number): boolean {
  const count = countOf.get(page);
  if (count === undefined) return false;
  if (count.tried || count.lasts) return true;
  const { from, last, running, file } = count.press;
  const busy = file !== undefined || running.size > 0 || at - last <= QUIET_MS;
  if (busy && at - from <= MOST_MS) return true;
  endIn(page);
  return false;
}

/**
 * Whether `page` sends nothing more by itself for the agent's press: the press no longer counts,
 * it led to a send that was stopped, or it asked nothing for `quiet` ms when that is given.
 */
export function pressSettled(page: object, at: number, quiet?: number): boolean {
  const count = pressOn(page, at) ? countOf.get(page) : undefined;
  if (count === undefined || count.tried || count.press.stopped) return true;
  if (quiet === undefined) return count.lasts;
  return count.press.running.size === 0 && at - count.press.last >= quiet;
}

/** The agent starts an act on a list of `page`, which may then ask its site for its options. */
export function listOpens(page: object): void {
  listing.add(page);
}

/**
 * The agent acts on `page` again at `at`, which ends the hold of an answer it gave before, once what
 * the answer made the page ask is over: the page may send its form when it hears of that.
 */
export function answerOver(page: object, at: number): void {
  listing.delete(page);
  const press = countOf.get(page)?.press;
  if (press?.answers !== true || stands(page)) return;
  if (press.running.size === 0 && at - press.last >= ANSWERED_MS) endIn(page);
}

/** The pages in which a press of the agent's counts at `at`. */
export const pressedPages = (at: number): readonly object[] =>
  [...countOf.keys()].filter((page) => pressOn(page, at));

/** The agent's press counts in `page` no more. */
function endIn(page: object): void {
  countOf.delete(page);
  gone.delete(page);
}

/** What the fields held whose form waits at `at` if `page` sends it, when its hold read any. */
export const fileHeld = (page: object, at: number): PressKind["file"] =>
  pressOn(page, at) ? countOf.get(page)?.press.file : undefined;

/** The page whose button the agent pressed for what `page` sends now, if it pressed one. */
export const pressedFor = (page: object): object | undefined => countOf.get(page)?.press.page;

/** The field the browser adds to a form for the button the agent pressed in `page`, if any. */
export const buttonFor = (page: object): PressedForm["button"] =>
  countOf.get(page)?.press.form?.button;

/** Whether `page` was stopped from sending and the person has not acted there since. */
export function stands(page: object): boolean {
  const count = countOf.get(page);
  return count !== undefined && (count.tried || count.lasts);
}

/** Whether something the agent's last press in `page` led to was stopped, and nothing before it. */
export const triedIn = (page: object): boolean => countOf.get(page)?.tried === true;

/**
 * What the step of a pick or of a typing before this one still asks in `page`, whose answer can make
 * it send, and what `page` and those `reached` asked by themselves `since` then.
 */
function stillRunning(
  page: object,
  { picks, typed, since = Infinity }: PressKind,
  reached: readonly object[],
): Set<number> {
  const before = countOf.get(page)?.press;
  const goesOn = (picks && before?.picks) === true || (typed && before?.typed) === true;
  const own = [...asked].filter(
    ([, { page: one, at }]) => at >= since && (one === page || reached.includes(one)),
  );
  return new Set([...(goesOn ? (before?.running ?? []) : []), ...own.map(([id]) => id)]);
}

/** A press of `kind` starts to count in `page` and in the pages `reached` at `at`. */
function countIn(
  page: object,
  at: number,
  kind: PressKind & Pick<Press, "goesOn">,
  reached: readonly object[],
): void {
  // Nothing asks about a page that closed, so one whose press is over is let go here.
  for (const each of gone) pressOn(each, at);
  const running = stillRunning(page, kind, reached);
  const press = { ...kind, page, from: at, last: at, stopped: false, running };
  for (const id of running) runs.set(id, [...(runs.get(id) ?? []), press]);
  for (const each of [page, ...reached])
    countOf.set(each, { press, lasts: stands(each), tried: false });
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
  countIn(page, at, kind, reached);
}

/** Gives `opened`, a page that `opener` opened, the agent's press in `opener`, if there is one. */
export function pressCarried(opener: object, opened: object): void {
  const count = countOf.get(opener);
  if (count !== undefined) countOf.set(opened, { ...count });
}

/** The person pressed in `page`, so what it sends now is theirs. */
export function personActs(page: object): void {
  // A page that is gone hears no press, so this one answers what its worker tried for it too.
  const answered = [...gone].filter((each) => stands(each) || !countOf.has(each));
  for (const each of [page, ...answered]) {
    endIn(each);
    owed.delete(each);
  }
}

/** The person let go at `at` what `page` held, which counts as their press in it. */
export function personLetsGo(page: object, at: number): void {
  letGo.set(page, at);
  personActs(page);
}

/** `page` crashed, so what the person let go there goes on to nothing the tab opens next. */
export function letGoEnds(page: object): void {
  letGo.delete(page);
  const press = countOf.get(page)?.press;
  if (press !== undefined) press.goesOn = undefined;
}

/**
 * Whether the person let go what `page` held just before `at`, and the agent pressed nothing since,
 * there or in a page that `near` gives, or without it in any page.
 */
export function letGoJust(page: object, at: number, near?: () => readonly object[]): boolean {
  const since = letGo.get(page) ?? -Infinity;
  if (at - since > QUIET_MS) return false;
  const counts =
    near === undefined
      ? countOf.values()
      : [page, ...near()].flatMap((one) => countOf.get(one) ?? []);
  return [...counts].every(({ press }) => press.from <= since);
}

/**
 * A request of `page` still waits at `at` for the person's Send it, so what the page sends by
 * itself waits too, but for what goes on where the person just let it send, to `goesOn`.
 */
export function waitsStill(page: object, at: number, goesOn?: string): void {
  if (!pressOn(page, at)) countIn(page, at, { goesOn }, []);
  const count = countOf.get(page);
  if (count !== undefined) count.tried = true;
}

/** `page` closed. A worker it gave its form to can still send, so its press goes on counting. */
export function pageGone(page: object): void {
  if (countOf.has(page) || owed.has(page)) gone.add(page);
}

// Where each page has opened sockets, whose words show as no request.
const talking = new WeakMap<object, Set<string>>();

/** `page` shows another document, which saved nothing yet and opened no socket. */
export function pageLeft(page: object): void {
  saves.delete(page);
  heard.delete(page);
  talking.delete(page);
  // An address the person gave the tab ends the hold, but for what the page before was stopped from.
  if (showsPersons(page)) endIn(page);
}

/** Whether a socket to `url` may take a form. A help desk's or a counter's own takes none. */
const mayTell = (url: string): boolean => !isOf(HELP_DESKS, url) && !counts(url);

/** `page` opens a socket to `url`. */
export function noteSocket(page: object, url: string): void {
  if (mayTell(url)) talking.set(page, noted(url, talking.get(page)));
}

/** A socket's address as a page's of the same site is written. */
const asPage = (url: string): string => url.replace(/^ws(?=s?:)/i, "http");

/**
 * Whether `to` is on the site of `from`, its host and port by the same scheme, as a site card
 * reads a site, or that site moved to https as Chromium moves it: the port kept, or 80 made 443.
 */
export function sameSite(from: string, to: string): boolean {
  const site = webSiteOf(asPage(to));
  const before = URL.parse(asPage(from));
  if (site === undefined || before === null) return false;
  if (site === webSiteOf(before.href)) return true;
  return before.protocol === "http:" && site === webSiteOf(`https:${before.href.slice(5)}`);
}

/** Whether `sent` opens a socket over which a page could tell a site something. */
export const opensTalk = ({ type, url }: Sent): boolean => type === "webSocket" && mayTell(url);

/**
 * Whether `sent` opens the first such socket of `page` to its site, which no hold can stop once it is
 * open. A page that has opened one there could say it by that, so another adds nothing.
 */
const startsTalk = (page: object, sent: Sent): boolean =>
  opensTalk(sent) && ![...(talking.get(page) ?? [])].some((one) => sameSite(one, sent.url));

/** Whether what `page` sends may show as no request, so that nothing can hold it. */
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
// Services whose chat a site shows in a corner of its page. Their sockets take no form of the site.
const HELP_DESKS = [
  "crisp.chat",
  "drift.com",
  "freshchat.com",
  "intercom.io",
  "livechatinc.com",
  "tawk.to",
  "tidio.co",
  "zopim.com",
];
// Datadog's hosts have a name of their own for each region, as browser-intake-us5-datadoghq.com.
const DATADOG = /^browser-intake-(?:[a-z0-9]+-)?datadoghq\.(?:com|eu)$/;

const hostOf = (url: string): string => URL.parse(url)?.hostname ?? "";

/** Whether `url` goes to one of `sites`, or to a host under one. */
function isOf(sites: readonly string[], url: string): boolean {
  const host = hostOf(url);
  return sites.some((one) => host === one || host.endsWith(`.${one}`));
}

/** Whether `url` goes to a service that counts visits or errors. */
export const counts = (url: string): boolean => DATADOG.test(hostOf(url)) || isOf(COUNTERS, url);

/**
 * Whether `sent` takes a page or a frame of it to an address that carries fields of `form`, as a
 * form sent by GET does, wherever it goes.
 */
function carriesFields({ url, type }: Sent, form: PressedForm | null | undefined): boolean {
  const to = NAVIGATIONS.has(type) ? URL.parse(url) : null;
  if (form === undefined || to === null || to.search === "") return false;
  if (form === null || [...to.searchParams.keys()].some((name) => form.names.includes(name)))
    return true;
  // The page can add a field as its form leaves, which no read before the press shows.
  const own = URL.parse(form.to ?? "");
  return own !== null && own.origin === to.origin && own.pathname === to.pathname;
}

/** Whether `sent` sends something, rather than asks for it. */
export const sends = ({ method }: Sent): boolean => !READS.has(method.toUpperCase());
const reports = ({ type, url }: Sent): boolean => REPORTS.has(type) || counts(url);

/**
 * Whether `sent` waits for the person while `count` counts for its page. After a file only what
 * carries the form does, by the fields `file` read, until the page tried to send that. As a field is
 * left, all does but its answer.
 */
function waits(
  sent: Sent,
  { press, tried, lasts }: Count,
  file: FormAnswers | null | undefined,
): boolean {
  if (carriesFields(sent, press.form)) return true;
  if (file === undefined || file === null || tried || lasts) return sends(sent);
  if (press.leaves !== undefined && sends(sent)) return !givesAlone(sent, press.leaves, file);
  return (sends(sent) || NAVIGATIONS.has(sent.type)) && carries(sent, file);
}

/** What `press` read of `page`. As a field is left, no other page its scripts reach was read. */
const readIn = (press: Press, page: object): FormAnswers | null | undefined =>
  press.leaves !== undefined && press.page !== page ? null : press.file;

/** The pages of `on` wait for the request `id` from `at`, so they may send once it ends. */
function waitFor(id: number, at: number, on: Iterable<Press>): void {
  runs.set(id, [...on]);
  for (const press of on) {
    press.last = at;
    press.running.add(id);
  }
}

/**
 * What happens to `sent` in a page where no press counts: it passes, unless the tab was stopped
 * from sending there and the person has not acted in it since.
 */
function weighOwn(page: object, sent: Sent, at: number): "pass" | "hold" {
  const again = owed.get(page)?.has(sent.url) === true;
  if (again && (sends(sent) || NAVIGATIONS.has(sent.type) || opensTalk(sent))) return "hold";
  asked.set(sent.id, { page, at });
  noteSaved(page, sent, at);
  return "pass";
}

/**
 * `page` sent `sent`, which is a save of the page when no press led to it. What passed after the
 * agent typed carries none of the form then held, so it may be a save too.
 */
export function noteSaved(page: object, sent: Sent, at: number): void {
  const press = pressOn(page, at) ? countOf.get(page)?.press : undefined;
  if (press !== undefined && press.typed !== true) return;
  const theirs = sent.pressed === true || at - (letGo.get(page) ?? -Infinity) <= QUIET_MS;
  const own = !theirs && !listing.has(page) && stopped.get(page)?.has(sent.url) !== true;
  if (!sends(sent) || !own) return;
  if (press === undefined) return void saves.set(page, noted(sent.url, saves.get(page)));
  const shape = shapeOf(sent);
  if (shape === undefined) return;
  const all = heard.get(page) ?? new Map<string, Taken>();
  const taken = all.get(sent.url) ?? { shapes: new Set(), longs: new Set() };
  taken.shapes.add(shape);
  for (const one of longOf(sent)) taken.longs.add(one);
  heard.set(page, all.set(sent.url, taken));
}

/** A worker that only `pages` may use sent `sent`, which tells of a save when that is one page. */
export function noteWorkerSaved(pages: readonly object[], sent: Sent, at: number): void {
  const [page, ...others] = pages;
  if (page !== undefined && others.length === 0) noteSaved(page, sent, at);
}

/** Whether `sent` goes on with what the person let go at the start of `press`. */
const goesOnWith = ({ goesOn, from }: Press, { url }: Sent, at: number): boolean =>
  goesOn !== undefined && at - from <= QUIET_MS && sameSite(goesOn, url);

/**
 * Whether the request `sent` of `page` goes on, is stopped without a word, or waits for the person.
 */
export function weighSent(page: object, sent: Sent, at: number): "pass" | "drop" | "hold" {
  // Before all else, as it also notes that the page went elsewhere by itself.
  const opens = opensIt(page, sent);
  const count = pressOn(page, at) ? countOf.get(page) : undefined;
  if (count === undefined) return opens ? "pass" : weighOwn(page, sent, at);
  const { press } = count;
  // Only the page of the file itself was read, and none of the others its scripts reach.
  const unread = press.file !== undefined && press.page !== page && press.typed !== true;
  const file = unread ? null : readIn(press, page);
  if (sends(sent) && reports(sent)) return "drop";
  const goes = opens || saving(press, page, sent) || goesOnWith(press, sent, at);
  // Where only what carries the form waits, a socket opens, as a site may tell by it that it read a CV.
  const asks = !file || press.leaves !== undefined || count.tried || count.lasts;
  if (goes || !(waits(sent, count, file) || (asks && startsTalk(page, sent)))) {
    if (!goes) noteSaved(page, sent, at);
    waitFor(sent.id, at, [press]);
    return "pass";
  }
  pressTried(page, at, sent.url);
  return "hold";
}

/**
 * What happens to a request no page owns, as one of a service worker. While a press counts in a
 * page that `mayUse` the worker, it may be that page's own. No tab can show one that would wait, so
 * it is stopped and counts as a try of the pressed page.
 */
export function weighNobodys(
  sent: Sent,
  at: number,
  mayUse: (page: object) => boolean = () => true,
): "pass" | "drop" | "hold" {
  const on = pressedPages(at).filter(mayUse);
  const again = [...owed].some(([page, urls]) => urls.has(sent.url) && mayUse(page));
  const counting = on.flatMap((page) => {
    const count = countOf.get(page);
    return count === undefined ? [] : [{ page, count }];
  });
  if (sends(sent) && on.length > 0 && reports(sent)) return "drop";
  const held = counting.filter(
    ({ page, count }) =>
      !saving(count.press, page, sent) && waits(sent, count, readIn(count.press, page)),
  );
  if (sends(sent) && again && held.length === 0) return "hold";
  if (!sends(sent) || held.length === 0) {
    waitFor(sent.id, at, new Set(counting.map(({ count }) => count.press)));
    return "pass";
  }
  for (const { page } of held) {
    const pressed = pressedIn(page);
    stopIn(on.includes(pressed) ? pressed : page, sent.url);
    // The act that comes next is on the page pressed, which tells of it though it was another's.
    const count = countOf.get(pressed);
    if (count !== undefined) count.tried = true;
  }
  return "hold";
}

/** The request `id` ended at `at`, so its page may now go on to send. */
export function requestOver(id: number, at: number): void {
  for (const press of runs.get(id) ?? []) {
    press.running.delete(id);
    press.last = at;
  }
  runs.delete(id);
  asked.delete(id);
}
