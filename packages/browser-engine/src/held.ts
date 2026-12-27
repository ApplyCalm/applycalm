// The forms the guard refused (ARCHITECTURE §4.4), held rather than cancelled, so the person's
// Send it lets that same request go once, files included, as the owner chose on 2026-12-04. A
// change here is the owner's to read line by line (rule 28).
import { randomUUID } from "node:crypto";
import type { OnBeforeRequestListenerDetails, Session, WebContents } from "electron";
import { noteSocket, personLetsGo, requestOver, waitsStill } from "./agent-press.ts";
import { framesOf } from "./frames.ts";
import { siteOf as webSiteOf } from "./guard/site.ts";
import { pressedAfter } from "./presses.ts";
import { askOf, onceEach } from "./repeats.ts";
import {
  type Failed,
  heldLeft,
  heldWent,
  sendAnswered,
  sendMoved,
  sendOver,
} from "./send-watch.ts";

/** A form a tab holds: its id, which Send it names once, its tab, and the site it goes to. */
export interface HeldForm {
  readonly id: string;
  /** The id of the tab's page. A tab holds one form at most. */
  readonly tab: number;
  readonly site: string;
}

/** Who shows the forms the tabs hold, one line for each tab, with Send it. */
export interface FormWatch {
  /** Whether a line can show a form held now on `tabId`. When none can, a refused form is cancelled. */
  readonly takes: (tabId?: number) => boolean;
  /**
   * `form` is held. It takes the line of the form `replaced`: the one its tab held, which is
   * cancelled and never ended, or else the last one its tab held that ended unsent. A form Send it
   * let go is held no more, so a newer one replaces none.
   */
  readonly held: (form: HeldForm, replaced: string | undefined) => void;
  /**
   * The person's own press in the page sends what `form` holds. Settles, and never fails, once a
   * note of it was tried, before which it does not leave: Send it notes its own first too. A watch
   * that keeps no notes has none.
   */
  readonly letGo?: (form: HeldForm) => Promise<void>;
  /**
   * `form`, matched by its id, ended. A form the person sent can end after a newer one took its
   * tab's line.
   */
  readonly ended: (form: HeldForm, end: FormEnd) => void;
}

/**
 * How a held form ended: "sent", its site answered after Send it; "noAnswer", Send it let it go
 * and no answer came; "unsent", it is gone: dropped, its page left, closed or stopped.
 */
export type FormEnd = "sent" | "noAnswer" | "unsent";

/** How the session answers a request it was asked about in onBeforeRequest. */
export type Answer = (response: { readonly cancel: boolean }) => void;

interface Holding extends Also {
  readonly form: HeldForm;
  readonly page: WebContents;
  readonly watch: FormWatch;
  /** When it went on a line of its own, since a press sent only what another site gets. */
  readonly aside?: number | undefined;
  /** The other requests the same press of the agent's led to, which go or stop with it. */
  readonly also: Also[];
}

/** A held request: the one its line names, or one held with it. */
interface Also {
  readonly request: number;
  /** What it asks of its site, by which one the page sends again is known (repeats.ts). */
  readonly ask: string;
  /** Whether a script of the page sent it, so no page load waits on it. */
  readonly script: boolean;
  readonly method: string;
  /** The address it goes to, whose site alone Send it lets it go to. */
  readonly url: string;
  /** The frame that sent it, by its frame tree node, found again when it must stop. */
  readonly frame: number | undefined;
  readonly answer: Answer;
  /** When it was held. */
  readonly at: number;
}

/**
 * What hears how each of `all` requests that go together ended, for the one line of them all. It
 * says that no answer came once one had none, or once one never left this computer and another did.
 * An answer to `form`, the request of the form itself when no script sent it, says sent alone: the
 * page it brings ends what the page before still asked.
 */
function together(watch: FormWatch, all: number, form?: number): (request: number) => FormWatch {
  const ends: FormEnd[] = [];
  let told = false;
  let waits = form !== undefined;
  const ended = (request: number, line: HeldForm, end: FormEnd) => {
    ends.push(end);
    if (request === form) waits = false;
    const answered = request === form && end === "sent";
    const unanswered = !answered && (ends.includes("noAnswer") || new Set(ends).size > 1);
    if (told || waits || (!answered && !unanswered && ends.length < all)) return;
    told = true;
    watch.ended(line, unanswered ? "noAnswer" : end);
  };
  return (request) => ({ ...watch, ended: (line, end) => ended(request, line, end) });
}

// Where a form can go in a page's own window: the page, a frame, or an `<object>` or `<embed>`,
// whose frame's navigations Chromium names "object".
const FORM_PLACES: readonly string[] = ["mainFrame", "subFrame", "object"];

/** Whether `details` loads a page or a frame, as a form does that no script sends. */
export const loadsPage = ({ resourceType }: OnBeforeRequestListenerDetails): boolean =>
  FORM_PLACES.includes(resourceType);

// A page that sends again and again while one is held gets no more held with it than this.
const MOST_TOGETHER = 20;

// Each held form by its id, and by the id of its request.
const held = new Map<string, Holding>();
const heldRequests = new Map<number, Holding>();
// The form each tab holds, by the id of the tab's page.
const heldIn = new Map<number, Holding>();
// The requests Send it let go: a redirect brings one back to onBeforeRequest, where it passes while
// it stays on its site, and each waits for its site's answer, which tells that the form was sent.
const released = new Set<number>();
const sending = new Map<number, Holding>();
// The requests Send it let go that a site moved on, so a site had them though the next one fails.
const movedOn = new Set<number>();
// The last form each tab held that ended unsent, kept by the tab's page so it goes when the tab
// closes. The tab's next form takes its line, as the owner chose on 2026-12-04, since a page that
// sends its form again ends the held one before the newer reaches the guard.
const lapsed = new WeakMap<WebContents, string>();

// A form's line names the host it goes to, or the whole address when it has none.
function siteOf(url: string): string {
  const host = URL.parse(url)?.host;
  return host === undefined || host === "" ? url : host;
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

/**
 * Whether the request `request`, now going to `url`, is one Send it let go, which the guard weighs
 * no more while it goes to the site it was let go to.
 */
export function passes(request: number, url: string): boolean {
  const holding = sending.get(request);
  if (!released.has(request) || holding === undefined || !sameSite(holding.url, url)) return false;
  // The next move is weighed from here, so a form its site moved to https goes back to http on a
  // Send it alone.
  sending.set(request, { ...holding, url });
  return true;
}

/**
 * Whether the request `request` is one Send it let go that its site moved to another site. That
 * site had the form, so its line ends sent, and the guard weighs the request again as a new form.
 */
export function movedOff(request: number): boolean {
  if (!released.has(request)) return false;
  const holding = sending.get(request);
  released.delete(request);
  movedOn.delete(request);
  sending.delete(request);
  holding?.watch.ended(holding.form, "sent");
  return true;
}

/** Whether `page` shows no page: a tab a page opened only to send the form it holds. */
const showsNothing = (page: WebContents): boolean => !page.isDestroyed() && page.getURL() === "";

/**
 * Cancels a refused form in `page`. Stopping the page first ends its navigation as a newer one
 * would, so it keeps showing the form rather than an error page. A tab that shows no page closes,
 * and its request goes with it.
 */
export function cancelForm(page: WebContents, answer: Answer, script = false): void {
  if (script) return answer({ cancel: true });
  if (showsNothing(page)) return page.close();
  if (!page.isDestroyed()) page.stop();
  answer({ cancel: true });
}

function forget(holding: Holding): void {
  held.delete(holding.form.id);
  heldRequests.delete(holding.request);
  if (heldIn.get(holding.form.tab) === holding) heldIn.delete(holding.form.tab);
}

/**
 * Cancels the form `holding` in its own frame. `window.stop()` there ends its navigation as a newer
 * one would, so the frame keeps its form. The page can change `stop` or make it throw, so the
 * request is cancelled however the script ends. A frame that is gone took its request with it.
 */
function stopIn(holding: Holding): void {
  const cancel = () => holding.answer({ cancel: true });
  if (holding.script) return cancel();
  const frame = framesOf(holding.page).find((each) => each.frameTreeNodeId === holding.frame);
  if (frame === undefined) return cancel();
  void frame.executeJavaScript("window.stop(); null").then(cancel, cancel);
}

/** Stops the requests held with `holding`, or those of them held since `from`. */
function stopOthers(holding: Holding, from = -Infinity): void {
  const others = holding.also.splice(0);
  holding.also.push(...others.filter(({ at }) => at < from));
  for (const { at, answer } of others) if (at >= from) answer({ cancel: true });
}

/**
 * Ends `prior`, which the tab held, since its frame `frame` sent a newer form, and gives what its
 * scripts sent. That goes on with the newer one, as a page saves a draft and then sends its form.
 */
function replace(prior: Holding, frame: number | undefined): Also[] {
  forget(prior);
  const { request, ask, script, method, url, answer, at } = prior;
  const others = prior.also.splice(0);
  const { frame: from } = prior;
  if (script) return [{ request, ask, script, method, url, frame: from, answer, at }, ...others];
  // A newer form from the same frame has already ended the older one's navigation.
  if (prior.frame === frame) answer({ cancel: true });
  else stopIn(prior);
  return others;
}

/** The last form `page`'s tab held that ended unsent, which its next form replaces, once. */
function lapsedIn(page: WebContents): string | undefined {
  const form = lapsed.get(page);
  lapsed.delete(page);
  return form;
}

/**
 * Holds the request of `details`, a form `page` sent, in place of any its tab held. One a script
 * sends joins what its tab holds, as a page may send several for one press.
 */
export function holdForm(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
  answer: Answer,
  watch: FormWatch,
): void {
  const script = !loadsPage(details);
  const prior = heldIn.get(page.id);
  const { id: request, method, url } = details;
  const frame = details.frame?.frameTreeNodeId;
  const ask = askOf(details);
  const one = { request, ask, script, method, url, frame, answer, at: Date.now() };
  if (script && prior !== undefined) {
    if (prior.also.length >= MOST_TOGETHER) return answer({ cancel: true });
    prior.also.push(one);
    return;
  }
  const also = prior === undefined ? [] : replace(prior, frame);
  show({ page, watch, ...one, also }, prior?.form.id ?? lapsedIn(page));
}

/** Holds `sent` on a line of its own, or on the line of the form `replaced`. */
function show(sent: Omit<Holding, "form">, replaced?: string): void {
  const form = { id: randomUUID(), tab: sent.page.id, site: siteOf(sent.url) };
  const holding = { ...sent, form };
  held.set(form.id, holding);
  heldRequests.set(sent.request, holding);
  heldIn.set(form.tab, holding);
  sent.watch.held(form, replaced);
}

/**
 * Puts `others`, held with `sent`, which just went, on a line of their own, if one can show them. A
 * press that sent `sent` is no yes to another site, so those that go to one wait for the next.
 */
function waitAgain(sent: Holding, others: readonly Also[]): boolean {
  const [first, ...also] = others;
  if (first === undefined) return false;
  const shows = !sent.page.isDestroyed() && sent.watch.takes(sent.form.tab);
  if (shows) show({ ...sent, ...first, also, aside: Date.now() });
  else for (const { answer } of others) answer({ cancel: true });
  return shows;
}

/**
 * Whether `page` holds something for the site of `url` that no press of the person's was a yes to: a
 * press in the page is one to the page's own site and to the one its line names, and what waits on a
 * line since another press needs a new one.
 */
export function forAnother(page: WebContents, url: string): boolean {
  const holding = page.isDestroyed() ? undefined : heldIn.get(page.id);
  if (holding === undefined || sameSite(page.getURL(), url)) return false;
  const { aside } = holding;
  if (sameSite(holding.url, url)) return aside !== undefined && !pressedAfter(page, aside);
  return holding.also.some((one) => sameSite(one.url, url));
}

/**
 * The person's own press in `page` sends the request of `details`. One its tab holds that asks the
 * same goes no more, and gets no answer, as `onceEach` says. The line of such a one tells how the
 * person's own ended, and what was held with it waits on. Gives what the request must wait for
 * before it leaves, if anything: the note that such a line's form goes.
 */
export function sentByPerson(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
): Promise<void> | undefined {
  const holding = heldIn.get(page.id);
  if (holding === undefined) return undefined;
  const ask = askOf(details);
  const others = holding.also.splice(0).filter((one) => one.ask !== ask);
  if (holding.ask !== ask) {
    holding.also.push(...others);
    return undefined;
  }
  forget(holding);
  sending.set(details.id, holding);
  heldWent(details.id, holding.form.id);
  // A form the browser itself sent would keep its frame loading for ever.
  if (!holding.script) stopIn(holding);
  // What the page sends next goes on the person's own press, whatever still waits.
  queueMicrotask(() => void waitAgain(holding, others));
  return holding.watch.letGo?.(holding.form);
}

/**
 * The person's Send it: lets the form `id` go, once, with what its page sent to the same site. False
 * when no form `id` is held.
 */
export function sendForm(id: string): boolean {
  const holding = held.get(id);
  if (holding === undefined) return false;
  forget(holding);
  const all = holding.also.splice(0);
  const others = all
    .filter(({ url }) => sameSite(holding.url, url))
    .map((one) => ({ ...holding, ...one }));
  const elsewhere = all.filter(({ url }) => !sameSite(holding.url, url));
  // In the order the page sent them, as a site may need a draft before the form it is for.
  const going = onceEach([holding, ...others]);
  const form = holding.script ? undefined : holding.request;
  const watchOf = together(holding.watch, going.length, form);
  for (const each of going) {
    released.add(each.request);
    sending.set(each.request, { ...each, watch: watchOf(each.request) });
  }
  // What the page sends next goes on the person's press too, as after their press of its button.
  personLetsGo(holding.page, Date.now());
  const lefts = going.map((one) => ({ ...one, id: one.request }));
  heldLeft(holding.page, lefts, { form: id, named: holding.request, loads: !holding.script });
  for (const { answer } of going) answer({ cancel: false });
  // Their line opens once whoever called has noted that this one went.
  queueMicrotask(() => {
    // They go to sites that line did not name, so what the page sends there waits too.
    if (waitAgain(holding, elsewhere)) waitsStill(holding.page, Date.now(), holding.url);
  });
  return true;
}

/**
 * Drops every form held (or only the forms `forms` names, when given), as Hand back, a turn that
 * uses the tab, a move out of work and a closed posting do (§4.4). A tab that shows no page, which
 * a page opened only to send its form, closes.
 */
export function dropForms(forms?: ReadonlySet<string>): void {
  for (const holding of held.values()) {
    if (forms !== undefined && !forms.has(holding.form.id)) continue;
    forget(holding);
    if (!showsNothing(holding.page)) lapsed.set(holding.page, holding.form.id);
    stopOthers(holding);
    cancelForm(holding.page, holding.answer, holding.script);
    holding.watch.ended(holding.form, "unsent");
  }
}

/** Whether `page` holds something it sent, which waits for the person's Send it. */
export const holdsAny = (page: WebContents): boolean => !page.isDestroyed() && heldIn.has(page.id);

/**
 * Whether a load of `page`, or of a frame of it, waits since `from` for the person's Send it. Until
 * it ends, Chromium answers nothing the engine asks of what is loaded there.
 */
export function loadHeld(page: WebContents, from: number): boolean {
  const holding = page.isDestroyed() ? undefined : heldIn.get(page.id);
  return holding !== undefined && !holding.script && holding.at >= from;
}

/**
 * Drops what scripts of `page` sent since `from` and its tab holds, for a page that stands still
 * until then. What it held before waits on for the person.
 */
export function dropScriptOf(page: WebContents, from: number): void {
  const holding = page.isDestroyed() ? undefined : heldIn.get(page.id);
  if (holding === undefined) return;
  if (holding.script && holding.at >= from) dropForms(new Set([holding.form.id]));
  else stopOthers(holding, from);
}

/** Forgets the request `request` held with another, which its page ended itself. */
function forgetOther(request: number): void {
  for (const { also } of heldIn.values()) {
    const at = also.findIndex((one) => one.request === request);
    if (at >= 0) also.splice(at, 1);
  }
}

/** The request `request` reached its site, so a form Send it let go was sent. */
function reached(request: number): void {
  const holding = sending.get(request);
  if (holding === undefined) return;
  sending.delete(request);
  holding.watch.ended(holding.form, "sent");
}

// Errors Chromium gives only before any byte leaves this computer. ERR_INTERNET_DISCONNECTED can
// also fire on a socket read after upload, so it stays out and ends as noAnswer.
const NEVER_LEFT: ReadonlySet<string> = new Set([
  "net::ERR_NAME_NOT_RESOLVED",
  "net::ERR_NAME_RESOLUTION_FAILED",
  "net::ERR_ADDRESS_UNREACHABLE",
  "net::ERR_CONNECTION_REFUSED",
  "net::ERR_CONNECTION_TIMED_OUT",
  "net::ERR_PROXY_CONNECTION_FAILED",
]);
/** Whether Chromium's `error` occurs only before any byte of a form can leave this computer. */
export const neverLeft = (error: string): boolean =>
  NEVER_LEFT.has(error) || error.startsWith("net::ERR_CERT_");

function howFailed(error: string): Failed {
  if (neverLeft(error)) return "neverLeft";
  return error === "net::ERR_ABORTED" ? "dropped" : "noAnswer";
}

/**
 * The request `request` ended with `error`, without its site's answer: a form held is gone, and
 * one Send it let go had no answer, as the owner chose on 2026-12-04, since the site may have had
 * it all the same, unless the error came before the form left this computer.
 */
function failed(request: number, error: string): void {
  released.delete(request);
  const wasMoved = movedOn.delete(request);
  const holding = heldRequests.get(request) ?? sending.get(request);
  if (holding === undefined) return forgetOther(request);
  const wasHeld = heldRequests.has(request);
  if (wasHeld) {
    lapsed.set(holding.page, holding.form.id);
    stopOthers(holding);
  }
  forget(holding);
  sending.delete(request);
  const unsent = wasHeld || (!wasMoved && neverLeft(error));
  holding.watch.ended(holding.form, unsent ? "unsent" : "noAnswer");
}

// A 307 or 308, Chromium's own move to https among them, sends the same form again to the new
// address, so only that address's answer tells that the form was sent.
const SENDS_AGAIN: ReadonlySet<number> = new Set([307, 308]);

/** Follows how each held form ends, on the session of the tabs. */
export function followForms(tabs: Session): void {
  tabs.webRequest.onBeforeRedirect((details) => {
    if (!SENDS_AGAIN.has(details.statusCode)) {
      reached(details.id);
      sendAnswered(details.id, details.statusCode);
    } else {
      sendMoved(details.id);
      if (sending.has(details.id)) movedOn.add(details.id);
    }
  });
  tabs.webRequest.onResponseStarted((details) => {
    // One Send it let go is open from here on, and nothing said over it can be held.
    const { resourceType, webContents: page, url } = details;
    if (resourceType === "webSocket" && page !== undefined) noteSocket(page, url);
    reached(details.id);
    sendAnswered(details.id, details.statusCode);
  });
  tabs.webRequest.onCompleted((details) => {
    requestOver(details.id, Date.now());
    void sendOver(details.id);
    released.delete(details.id);
    movedOn.delete(details.id);
  });
  tabs.webRequest.onErrorOccurred((details) => {
    requestOver(details.id, Date.now());
    void sendOver(details.id, howFailed(details.error));
    failed(details.id, details.error);
  });
}
