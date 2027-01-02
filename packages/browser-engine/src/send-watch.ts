// Follows a form the person's own press sent, or their Send it, to what its site answered and what
// the page says after, so the application can move to Applied by itself on any site (PRD, Journey B
// step 9). It lets nothing go and holds nothing: the guard has decided before it is told.
import type { WebContents } from "electron";
import { carryForm, followAnswers, formPosts, loadsForm } from "./form-answers.ts";
import { frameLoads } from "./frame-loads.ts";
import { framesOf } from "./frames.ts";
import { sendsNothing, way } from "./on-their-way.ts";
import {
  givesThanks,
  type Outcome,
  outcomeOf,
  type PageSaid,
  pressSends,
  pressSubmits,
} from "./outcome.ts";
import { opensNow } from "./opening.ts";
import { hostOf, keepPresses, pressLands, type Said } from "./press-said.ts";
import { agentActing, carryActs, carryPress, type MenuOnly, MODIFIERS } from "./presses.ts";
import {
  carryLook,
  forgetLook,
  heldLookOver,
  lastLook,
  lookAtOpener,
  type Look,
  lookBefore,
  lookLetGo,
  mayHaveSent,
  saidAt,
  saidBy,
  wait,
} from "./send-looks.ts";

/** How a form the person sent ended, as far as the page tells. */
export interface SendEnd {
  /** "step" for a held form of a button that only moves on, once the person went on from it. */
  readonly outcome: Outcome | "step";
  /** The host of the page that sent it. */
  readonly site: string;
  /** The addresses of the page and of its frames that sent it. */
  readonly from: readonly string[];
  /** The addresses of the page that said it arrived, and of its frames. */
  readonly shownAt: readonly string[];
  /** The forms the guard had held that went with it, by their ids (held.ts). */
  readonly held: readonly string[];
}

/** The application stays the same if its tab closes or another application takes it. */
interface Recipient {
  readonly application: number;
  readonly tell: (end: SendEnd) => void | Promise<void>;
}

export interface SendWatch {
  readonly begins: (tabId: number) => Recipient | undefined;
}

/** Whether a page holds something it sent, which waits for the person's Send it. */
type Holds = (page: WebContents) => boolean;

/** A request the guard let go, as far as the watch needs it. */
export interface Left {
  readonly id: number;
  readonly url: string;
  readonly method: string;
  /** The frame that sent it, by its frame tree node. */
  readonly frame: number | undefined;
  /** Chromium's name for what asked, as a beacon. */
  readonly type?: string;
}

/** How a request came to leave. */
interface Leaving {
  /** Whether the form itself loads a page, as no script's request does. */
  readonly loads: boolean;
  /** The held form the person's Send it let go in it, which names a form whatever button began it. */
  readonly letGo?: string;
  /** Whether it left on the person's press. One that did not only joins what their press began. */
  readonly pressed: boolean;
  /** The page they pressed in, when it is another. */
  readonly sender?: WebContents;
}

/** A form on its way, with every request the same press led to. A press has one at most. */
interface Sending extends Recipient {
  /** The page whose words count, which is the new tab once the form left from there. */
  page: WebContents;
  readonly before: Look;
  readonly began: number;
  /** The frames that sent it on the press or began its load, not those that only sent something meanwhile. */
  readonly frames: Set<number>;
  loads: boolean;
  letGo: boolean;
  /** The held forms that went with it, by Send it or the person's own press, by their ids. */
  readonly held: Set<string>;
  /** The last request of it that loads a page, which a second click puts in the first one's place. */
  form: number | undefined;
  readonly first: number;
  readonly holds: Holds;
  /** The requests no site has answered yet, and whether each left on the press. */
  readonly open: Map<number, boolean>;
  /** Whether a site had any of it. */
  reached: boolean;
  /** Whether a request of it failed. */
  lost: boolean;
  /** Whether its page gave thanks for an application, whatever the button's name says. */
  thanked: boolean;
  /** Until when the page is read, once its site answered. */
  until: number | undefined;
  over: boolean;
  /** What tells the app of its end, once it is over. */
  told?: Promise<void>;
}

// How long a page may take to say thanks once its site answered, and how often it is read.
const SAYS_WITHIN_MS = 10_000;
const LOOK_EVERY_MS = 250;
// What the page sends by itself later keeps the watch no longer than this.
const LATER_WITHIN_MS = 60_000;
// The page must say it twice, so a word of thanks shown before a last request leaves counts for none.
const TIMES_SAID = 2;

const watches = new WeakMap<WebContents, SendWatch & { readonly holds: Holds }>();
const sendings = new WeakMap<WebContents, Sending>();
// The form each press sent, by the look taken then. Once it is over, the press sends no other.
const byPress = new WeakMap<Look, Sending>();
const byRequest = new Map<number, Sending>();
const loadsIn = new WeakMap<WebContents, ReturnType<typeof frameLoads>>();

const answered = ({ open, until }: Sending): boolean => until !== undefined && open.size === 0;

/**
 * Tells `watch` how each form the person sends from `page` ended, from now on. `holds` tells which
 * pages hold something back. A key of `noUse`, such as copy, ends no watch.
 */
export function watchSends(
  page: WebContents,
  watch: SendWatch,
  holds: Holds,
  noUse: MenuOnly = () => false,
): void {
  watches.set(page, { ...watch, holds });
  keepPresses(page);
  followAnswers(page);
  const loading = frameLoads();
  loadsIn.set(page, loading);
  // What the page shows after a newer press may be what that press opened, with no request to tell.
  const goesOn = () => {
    const sending = sendings.get(page);
    if (sending !== undefined) void endAs(sending, "goesOn");
  };
  page.on("before-mouse-event", ({ defaultPrevented }, { type, clickCount = 1 }) => {
    // The second press of a double click is the first one's. One the app takes is none.
    if (defaultPrevented || type !== "mouseDown") return;
    const press = pressLands(page);
    if (clickCount > 1) return;
    goesOn();
    if (!agentActing(page)) lookBefore(page, "pointer", press);
  });
  page.on("before-input-event", ({ defaultPrevented }, pressed) => {
    const { type, key, isAutoRepeat } = pressed;
    // One the app takes never reaches the page. One held down is one press. Shift alone is none.
    if (defaultPrevented || type !== "keyDown" || isAutoRepeat || MODIFIERS.has(key)) return;
    if (noUse(pressed)) return;
    goesOn();
    const sends = key === "Enter" || key === " ";
    const press = sends ? pressLands(page) : undefined;
    if (agentActing(page)) return;
    if (sends) lookBefore(page, key === " " ? "space" : "enter", press);
    else forgetLook(page);
  });
  page.on("did-navigate", () => loading.left());
  page.on("did-start-navigation", ({ isMainFrame, frame, initiator }) => {
    if (frame !== null) loading.starts(frame.frameTreeNodeId, initiator?.frameTreeNodeId);
    const sending = sendings.get(page);
    if (sending === undefined || !(agentActing(page) || opensNow(page))) return;
    const own = frame !== null && sending.frames.has(frame.frameTreeNodeId);
    if (isMainFrame || own) void endAs(sending, "goesOn");
  });
}

/**
 * Gives `page`, which `opener` opened, what the opener showed, as its form may leave from the new
 * tab, and the person's press there when it `carries` one.
 */
export function carrySend(opener: WebContents, page: WebContents, carries: boolean): void {
  carryForm(opener, page);
  carryActs(opener, page);
  if (!carries) return lookAtOpener(opener, page);
  carryPress(opener, page);
  carryLook(opener, page);
}

const isPartOf = ({ fields, file, pressed = "" }: PageSaid): boolean =>
  fields.length > 0 || file || pressed !== "";

/**
 * The frames of `sending` whose words count: the page, and the one the person pressed in. Any other
 * may show an application of another day. When no button tells where they pressed, or Send it let
 * the form go, each that showed a part of the form and sent something counts. From another tab, no
 * request tells which frame sent it.
 */
function countsIn(
  { before: { page: looked, main, addresses }, page, frames, letGo }: Sending,
  said: Said,
) {
  const pressedIn = (id: number) => (said.get(id)?.pressed ?? "") !== "";
  const ids = [...addresses.keys()];
  const bySending = letGo || !ids.some(pressedIn);
  return ids.filter((id) => {
    if (id === main) return true;
    const shown = said.get(id);
    if (shown === undefined || !isPartOf(shown)) return false;
    return looked !== page || pressedIn(id) || (bySending && frames.has(id));
  });
}

/**
 * Whether the frame the person pressed in sent `sending`. A press in one frame tells nothing of
 * what another frame, or the page around it, sends then. The page's own press counts for its
 * frames, as it may have one send its form. A form Send it let go, or one that left from a new tab,
 * names no such frame.
 */
function sentWherePressed({ before, page, frames, letGo }: Sending, said: Said): boolean {
  if (letGo || before.page !== page) return true;
  const ids = [...before.addresses.keys()].filter((id) => (said.get(id)?.pressed ?? "") !== "");
  return ids.length === 0 || ids.some((id) => id === before.main || frames.has(id));
}

/** What `ids` say, as one page, or nothing when none could be read. */
function together(said: Said, ids: readonly number[]): PageSaid | undefined {
  const each = ids.flatMap((id) => said.get(id) ?? []);
  if (each.length === 0) return undefined;
  return {
    text: each.map(({ text }) => text).join("\n"),
    fields: each.flatMap(({ fields }) => fields),
    password: each.some(({ password }) => password),
    file: each.some(({ file }) => file),
    invalid: each.some(({ invalid }) => invalid),
    buttons: each.flatMap(({ buttons }) => buttons),
    pressed: each.findLast(({ pressed = "" }) => pressed !== "")?.pressed ?? "",
  };
}

/**
 * How the watch of a form ends: its page said it arrived, it did not, or the person went on to
 * something else.
 */
type Ending = "applied" | "unclear" | "goesOn";

// The last request can finish before the page gives thanks, and before the app saves the answer.
const deciding = new Set<{ sending: Sending }>();

async function during(sending: Sending, work: Promise<void>) {
  const active = { sending };
  deciding.add(active);
  try {
    await work;
  } finally {
    deciding.delete(active);
  }
}

/** The forms on their way, and those whose answer is being read or saved. */
const live = () => new Set([...byRequest.values(), ...[...deciding].map(({ sending }) => sending)]);

/**
 * Ends every watch, as the app quits, so each form that may be an application asks at its next
 * start, and waits for each end that the app still saves. A quit is no sign that the person went on
 * from a step.
 */
export async function endSends(): Promise<void> {
  await Promise.all([...live()].map((sending) => endAs(sending, "unclear")));
}

/** The presses for this application that may have sent a form and have no saved answer yet. */
export async function pendingSends(application: number): Promise<number[]> {
  const pressed: number[] = [];
  for (const sending of live()) {
    if (sending.application !== application) continue;
    const seen = await saidAt(sending.before);
    const before = together(seen, countsIn(sending, seen));
    if (
      sending.loads ||
      sending.letGo ||
      (before && pressSends(before)) ||
      (await mayHaveSent(sending.before))
    )
      pressed.push(sending.first);
  }
  return pressed.toSorted((a, b) => a - b);
}

/** Ends `sending`, and tells of it unless it is only what a page saved after some other press. */
async function endAs(sending: Sending, ending: Ending, shownAt: readonly string[] = []) {
  if (sending.over) return sending.told;
  sending.over = true;
  for (const [id, one] of byRequest) if (one === sending) byRequest.delete(id);
  if (sendings.get(sending.page) === sending) sendings.delete(sending.page);
  // No site ever had it.
  if (!sending.reached && sending.open.size === 0) return;
  sending.told = during(sending, tellOf(sending, ending, shownAt));
  await sending.told;
}

async function tellOf(sending: Sending, ending: Ending, shownAt: readonly string[]) {
  const { addresses } = sending.before;
  const seen = await saidAt(sending.before);
  const ids = countsIn(sending, seen);
  const before = together(seen, ids);
  const sends = before !== undefined && pressSends(before);
  const held = [...sending.held];
  // A step the person already went on from needs no word of its own. A held form is no step once its
  // page gave thanks, as the other applications for the job would count it no more.
  const onwards = ending === "goesOn" && sends && !pressSubmits(before);
  const step = onwards && !(held.length > 0 && (await gaveThanks(sending, seen)));
  const asks = sending.loads || sending.letGo || sends || (await mayHaveSent(sending.before));
  if (ending !== "applied" && ((step && held.length === 0) || !asks)) return;
  const from = ids.flatMap((id) => addresses.get(id) ?? []);
  // A frame the page wrote itself has no host, and is the page's.
  const site = [...from.slice(1), ...from].map(hostOf).find((host) => host !== "") ?? "";
  const outcome = ending === "applied" ? "applied" : step ? "step" : "unclear";
  await sending.tell({ outcome, from, site, shownAt, held });
}

/** The addresses of the page of `sending` once it says that the form arrived, or nothing. */
async function saysNow(sending: Sending, seen: Said): Promise<readonly string[] | undefined> {
  const ids = countsIn(sending, seen);
  const before = together(seen, ids);
  if (before === undefined || !sentWherePressed(sending, seen)) return undefined;
  const [main, ...others] = framesOf(sending.page);
  if (main === undefined) return undefined;
  const frames = [main, ...others.filter(({ frameTreeNodeId }) => ids.includes(frameTreeNodeId))];
  const at = frames.map(({ url }) => url);
  const after = together(
    await saidBy(frames, "held"),
    frames.map(({ frameTreeNodeId }) => frameTreeNodeId),
  );
  if (after === undefined) return undefined;
  sending.thanked ||= givesThanks(before, after);
  return outcomeOf(before, after) === "applied" ? at : undefined;
}

/** Whether the page of `sending` gave thanks, which it may do just before the person goes on. */
async function gaveThanks(sending: Sending, seen: Said): Promise<boolean> {
  if (!sending.thanked && answered(sending) && !sending.page.isDestroyed())
    await saysNow(sending, seen);
  return sending.thanked;
}

/** Whether a site has yet to answer what the press sent, or the page has time left to say thanks. */
const mayYetSay = ({ open, until = 0 }: Sending): boolean =>
  [...open.values()].some(Boolean) || Date.now() < until;

/** Reads the page of `sending` until it says thanks, or its time is up. */
async function follow(sending: Sending): Promise<void> {
  const { before, holds } = sending;
  const seen = await saidAt(before);
  let times = 0;
  let kept = false;
  while (!sending.over && mayYetSay(sending) && !sending.page.isDestroyed()) {
    // What the page holds back may be the application, whatever it says of the rest.
    kept ||= holds(sending.page) || holds(before.page);
    const at = answered(sending) ? await saysNow(sending, seen) : undefined;
    // A request that left while the page was read may still fail.
    times = at !== undefined && answered(sending) ? times + 1 : 0;
    if (at !== undefined && times === TIMES_SAID)
      return endAs(sending, kept ? "unclear" : "applied", at);
    await wait(LOOK_EVERY_MS);
  }
  return endAs(sending, "unclear");
}

/** Whether one of the tabs `tabs` sent something of the person's press that no site answered yet. */
export const stillSending = (tabs: Iterable<number>): boolean => way.anyOf(tabs);

/** Whether a close of `tab` could drop a form of the person's, one that follows its file too. */
export const mayDropForm = (tab: number): boolean => way.holds(tab);

/** Calls `hear` as a site answered something they sent, or it failed, until what it gives is run. */
export const onAnswered = way.onOver;

function joins(sending: Sending, page: WebContents, { id, frame }: Left, how: Leaving): void {
  // What the page sends by itself tells nothing of a form that failed.
  if (sending.over || (sending.lost && !how.pressed)) return;
  if (how.loads && sending.page !== page) {
    const other = sendings.get(page);
    if (other !== undefined) void endAs(other, "goesOn");
    sendings.delete(sending.page);
    sending.page = page;
    sendings.set(page, sending);
  }
  sending.open.set(id, how.pressed);
  sending.loads ||= how.loads;
  if (how.letGo !== undefined) sending.held.add(how.letGo);
  sending.letGo ||= how.letGo !== undefined;
  if (how.loads) sending.form = id;
  // Once Send it let the form go, what else the page sends then tells of no frame.
  const sent = sending.letGo ? how.letGo !== undefined : how.pressed;
  const by = how.loads && frame !== undefined ? loadsIn.get(page)?.begunBy(frame) : undefined;
  if (sent) for (const one of [frame, by]) if (one !== undefined) sending.frames.add(one);
  byRequest.set(id, sending);
}

/** The guard let the request `left` of `page` go. */
export function sendLeft(page: WebContents, left: Left, leaving: Leaving): void {
  const nothing = sendsNothing(left);
  if (nothing && !loadsForm(page, left)) return;
  if (!nothing && left.type === "mainFrame") formPosts(page);
  way.left({ id: left.id, tab: page.id, pressed: leaving.pressed, at: Date.now() });
  // A form that carries its fields in its address is a search, which no watch of an end follows.
  if (nothing) return;
  // A site that moves a request on has it asked about again.
  if (byRequest.has(left.id)) return;
  const known = sendings.get(page);
  const before = leaving.pressed ? lastLook(leaving.sender ?? page) : known?.before;
  if (before === undefined) return;
  const same = byPress.get(before);
  if (same !== undefined) return joins(same, page, left, leaving);
  // A newer press tells more than the one before it.
  if (known !== undefined) void endAs(known, "goesOn");
  const watch = watches.get(page);
  const recipient = watch?.begins(page.id);
  if (watch === undefined || recipient === undefined) return;
  const sending: Sending = {
    first: left.id,
    page,
    before,
    began: Date.now(),
    frames: new Set(),
    loads: false,
    letGo: false,
    held: new Set(),
    form: undefined,
    ...recipient,
    holds: watch.holds,
    open: new Map(),
    reached: false,
    lost: false,
    thanked: false,
    until: undefined,
    over: false,
  };
  sendings.set(page, sending);
  byPress.set(before, sending);
  joins(sending, page, left, leaving);
}

/** A form the guard held: its id, the request its line named, and whether that one loads a page. */
interface HeldOf {
  readonly form: string;
  readonly named: number;
  readonly loads: boolean;
}

/** The person's Send it let `lefts` of `page` go, which the guard held on one line. */
export function heldLeft(
  page: WebContents,
  lefts: readonly Left[],
  { form, named, loads }: HeldOf,
): void {
  lookLetGo(page, named);
  for (const left of lefts) {
    // Whatever its method, the person said yes to sending it.
    way.left({ id: left.id, tab: page.id, pressed: true, at: Date.now() });
    sendLeft(page, left, { loads: loads && left.id === named, pressed: true, letGo: form });
  }
}

/** The person's own press sent the request `id`, just told of, which asks what `form` held. */
export const heldWent = (id: number, form: string): void => void byRequest.get(id)?.held.add(form);

/** The site of the request `id` answered with `status`, a redirect to another page among them. */
export function sendAnswered(id: number, status: number): void {
  way.over(id);
  const sending = byRequest.get(id);
  if (sending === undefined) return;
  const pressed = sending.open.get(id) !== false;
  sending.open.delete(id);
  sending.reached = true;
  // One request of the press that failed leaves in doubt what the page says of the others.
  if (status >= 400 || sending.lost) return void endAs(sending, "unclear");
  const first = sending.until === undefined;
  const until = Date.now() + SAYS_WITHIN_MS;
  const most = pressed ? until : Math.min(until, sending.began + LATER_WITHIN_MS);
  sending.until = Math.max(sending.until ?? 0, most);
  if (first) void during(sending, follow(sending));
}

/** The site of the request `id` had it, and moved it on whole to another address. */
export function sendMoved(id: number): void {
  const sending = byRequest.get(id);
  if (sending !== undefined) sending.reached = true;
}

/** How a request ended that no site answered: it never left, its page dropped it, or it failed. */
export type Failed = "neverLeft" | "dropped" | "noAnswer";

/** The request `id` is over, as `failed` says when its site gave no answer. */
export async function sendOver(id: number, failed?: Failed): Promise<void> {
  way.over(id);
  heldLookOver(id);
  const sending = byRequest.get(id);
  if (sending?.open.has(id) !== true || failed === undefined) return void byRequest.delete(id);
  // A second click on Submit drops the form's first page load for one just like it.
  const again = failed === "dropped" && sending.loads;
  if (again) await wait(LOOK_EVERY_MS);
  sending.open.delete(id);
  byRequest.delete(id);
  // Its site may have answered the second one meanwhile.
  if (again && sending.form !== id) return;
  sending.lost = true;
  if (failed !== "neverLeft") sending.reached = true;
  // One that never left may go again on the same press, which then asks.
  if (sending.reached) void endAs(sending, "unclear");
}
