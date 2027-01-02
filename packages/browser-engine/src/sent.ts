// What happens to a request the guard stops, and the weighing of every request that is no posted
// form (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import type { OnBeforeRequestListenerDetails, WebContents } from "electron";
import {
  letGoJust,
  noteSocket,
  noteWorkerSaved,
  opensTalk,
  pageGone,
  pressedPages,
  sends,
  type Sent,
  weighNobodys,
  weighSent,
} from "./agent-press.ts";
import {
  type Answer,
  cancelForm,
  forAnother,
  type FormWatch,
  holdForm,
  holdsAny,
  loadsPage,
  sentByPerson,
} from "./held.ts";
import { refusePost, refuseWorkers } from "./posts.ts";
import { mayPost, mayPostForWorker, type MenuOnly } from "./presses.ts";
import { openPages, reachedFrom, watchReach } from "./reach.ts";
import { lookHeld } from "./send-looks.ts";
import { type Left, sendLeft, type SendWatch, watchSends } from "./send-watch.ts";

const watching = new WeakMap<WebContents, FormWatch>();
// The origins the frames of each tab have shown, whose workers may still send for it.
const shown = new WeakMap<object, Set<string>>();

/**
 * Shows what `page` may not send by itself through `watch`, from now on, and tells `ends` how each
 * form the person sends ended, which a key that is the menu's alone leaves as it is.
 */
export function watchSent(
  page: WebContents,
  watch: FormWatch,
  ends?: SendWatch,
  menuOnly?: MenuOnly,
): void {
  watching.set(page, watch);
  if (ends !== undefined) watchSends(page, ends, holdsAny, menuOnly);
  watchReach(page);
  const origins = new Set<string>();
  shown.set(page, origins);
  page.on("did-frame-navigate", (_event, url) => {
    const origin = URL.parse(url)?.origin;
    if (origin !== undefined) origins.add(origin);
  });
  page.once("destroyed", () => pageGone(page));
}

/**
 * Whether the worker that sends a request with `referrer` may be one of `page`. A worker can name
 * no other site's address there, so one that names none may be any page's.
 */
function mayUse(page: object, referrer: string): boolean {
  const from = URL.parse(referrer)?.origin;
  return from === undefined || shown.get(page)?.has(from) !== false;
}

/** Weighs a request of no page, and tells of a stopped one each page it may have come from. */
function weighWorkers(details: OnBeforeRequestListenerDetails, sent: Sent, at: number): boolean {
  const { referrer } = details;
  const of = (page: object) => mayUse(page, referrer);
  const pages = openPages().filter(of);
  // No line can show a worker's request, so what no press was a yes to is stopped.
  const another = pages.filter((page) => sends(sent) && forAnother(page, sent.url));
  for (const page of another) refuseWorkers(page);
  if (another.length > 0) return false;
  // The person just pressed in a page the worker may send for, so what it sends is theirs, though
  // the agent's press may still count in another tab of its site.
  if (pages.some((page) => mayPostForWorker(page, at) || letGoJust(page, at))) return true;
  const fate = weighNobodys(sent, at, of);
  // A worker that names no site may be any page's, so its send is no save of one.
  if (fate === "pass" && URL.canParse(referrer)) noteWorkerSaved(pages, sent, at);
  if (fate === "hold") for (const page of pressedPages(at).filter(of)) refuseWorkers(page);
  return fate === "pass";
}

/** What can show a request held in `page`, or nothing when no line can now. */
export function watchedBy(page: WebContents): FormWatch | undefined {
  const watch = watching.get(page);
  return watch?.takes(page.id) === true ? watch : undefined;
}

/** What the watch of sent forms needs of `details`. */
const leftOf = (details: OnBeforeRequestListenerDetails): Left => ({
  id: details.id,
  url: details.url,
  method: details.method,
  frame: details.frame?.frameTreeNodeId,
  type: details.resourceType,
});

/** Holds a request of `page` for Send it when a line can show it, and stops it otherwise. */
export function refuse(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
  answer: Answer,
): void {
  const watch = watchedBy(page);
  if (watch === undefined) cancelForm(page, answer, !loadsPage(details));
  else {
    lookHeld(page, details.id);
    holdForm(page, details, answer, watch);
  }
}

/** Lets the request of `details` go on the person's own press in `page`, once a note says so. */
function letGo(page: WebContents, details: OnBeforeRequestListenerDetails, answer: Answer): void {
  const noted = sentByPerson(page, details);
  if (noted === undefined) answer({ cancel: false });
  else void noted.finally(() => answer({ cancel: false }));
}

/** Lets the form of `details`, which loads in `page`, go on the person's press in `sender`. */
export function letFormGo(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
  answer: Answer,
  sender: WebContents,
): void {
  sendLeft(page, leftOf(details), { loads: true, pressed: true, sender });
  letGo(sender, details, answer);
}

/**
 * Weighs a request that is no posted form, as a script's or a form that carries its fields in its
 * address: what the agent's press led to waits for the person (agent-press.ts).
 */
export function weighOther(details: OnBeforeRequestListenerDetails, answer: Answer): void {
  const [page, at] = [details.webContents, Date.now()];
  const { id, method, url, resourceType: type, uploadData: body } = details;
  const sent: Sent = { id, method, url, type, body };
  if (page === undefined) return answer({ cancel: !weighWorkers(details, sent, at) });
  const pressed = mayPost(page, at);
  const another = (sends(sent) || opensTalk(sent)) && forAnother(page, url);
  const fate = another ? "hold" : weighSent(page, { ...sent, pressed }, at);
  // What the page sends just after Send it is the person's too.
  const theirs = pressed || letGoJust(page, at, () => reachedFrom(page));
  // Electron tells of no socket a worker opens, so only a page's own are known.
  if (fate === "pass" && type === "webSocket") noteSocket(page, url);
  if (fate === "pass") sendLeft(page, leftOf(details), { loads: false, pressed: theirs });
  if (fate === "pass" && pressed) return letGo(page, details, answer);
  if (fate !== "hold") return answer({ cancel: fate === "drop" });
  refusePost(page);
  refuse(page, details, answer);
}

/**
 * `weigh`, which holds a request it fails on, or stops it when that fails too: a request with no
 * answer would wait where the person sees nothing of it. The failure rises, for the error log.
 */
export function holdsOnFailure<P, D extends { readonly webContents?: P }>(
  weigh: (details: D, answer: Answer) => void,
  hold: (page: P, details: D, answer: Answer) => void,
) {
  return (details: D, answer: Answer): void => {
    let answered = false;
    const once: Answer = (response) => {
      if (!answered) answer(response);
      answered = true;
    };
    try {
      weigh(details, once);
    } catch (error) {
      const page = details.webContents;
      try {
        if (page === undefined) once({ cancel: true });
        else if (!answered) hold(page, details, once);
      } catch {
        once({ cancel: true });
      }
      throw error;
    }
  };
}
