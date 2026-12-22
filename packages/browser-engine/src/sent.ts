// What happens to a request the guard stops, and the weighing of every request that is no posted
// form (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import type { OnBeforeRequestListenerDetails, WebContents } from "electron";
import {
  noteSocket,
  personActs,
  pressedPages,
  type Sent,
  weighNobodys,
  weighSent,
} from "./agent-press.ts";
import { type Answer, cancelForm, type FormWatch, holdForm, loadsPage } from "./held.ts";
import { refusePost } from "./posts.ts";
import { mayPost } from "./presses.ts";
import { watchReach } from "./reach.ts";

const watching = new WeakMap<WebContents, FormWatch>();

/** Shows what `page` may not send by itself through `watch`, from now on. */
export function watchSent(page: WebContents, watch: FormWatch): void {
  watching.set(page, watch);
  watchReach(page);
  // A page that is gone sends nothing, so its press stops no worker's request any more.
  page.once("destroyed", () => personActs(page));
}

/** Weighs a request of no page, and tells of a stopped one each page it may have come from. */
function weighWorkers(sent: Sent, at: number): boolean {
  const fate = weighNobodys(sent, at);
  if (fate === "hold") for (const page of pressedPages(at)) refusePost(page);
  return fate === "pass";
}

/** What can show a request held in `page`, or nothing when no line can now. */
export function watchedBy(page: WebContents): FormWatch | undefined {
  const watch = watching.get(page);
  return watch?.takes(page.id) === true ? watch : undefined;
}

/** Holds a request of `page` for Send it when a line can show it, and stops it otherwise. */
export function refuse(
  page: WebContents,
  details: OnBeforeRequestListenerDetails,
  answer: Answer,
): void {
  const watch = watchedBy(page);
  if (watch === undefined) cancelForm(page, answer, !loadsPage(details));
  else holdForm(page, details, answer, watch);
}

/**
 * Weighs a request that is no posted form, as a script's or a form that carries its fields in its
 * address: what the agent's press led to waits for the person (agent-press.ts).
 */
export function weighOther(details: OnBeforeRequestListenerDetails, answer: Answer): void {
  const [page, at] = [details.webContents, Date.now()];
  const { id, method, url, resourceType: type } = details;
  const sent: Sent = { id, method, url, type };
  if (page === undefined) return answer({ cancel: !weighWorkers(sent, at) });
  if (type === "webSocket") noteSocket(page, url, details.frame?.url ?? page.getURL());
  const fate = weighSent(page, { ...sent, pressed: mayPost(page, at) }, at);
  if (fate !== "hold") return answer({ cancel: fate === "drop" });
  refusePost(page);
  refuse(page, details, answer);
}
