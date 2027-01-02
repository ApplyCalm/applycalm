// When the person last pressed in each tab's page, and whether an act of the agent's runs, so a
// form a page sends leaves only on the person's own press (ARCHITECTURE §4.4), as the owner chose
// on 2026-12-03. A change here is the owner's to read line by line (rule 28).
import type { Input, WebContents, WebFrameMain } from "electron";
import { actMarks } from "./act-marks.ts";
import { personActs } from "./agent-press.ts";
import { domainsOf, groupOf, holding, noteFrames } from "./reach.ts";
import { type HeardInput, isSentAs, type SentInput } from "./sent-input.ts";

/** How long a press counts for what the page then sends, as Chromium counts a press. */
export const PRESS_COUNTS_MS = 5000;

/** A press of the person's: when it came, and the count of the agent's acts by then. */
interface Press {
  readonly at: number;
  readonly acts: number;
}

const pressed = new WeakMap<WebContents, Press>();
/** How many times the person's presses in a page ended at once: by Hand back, pointing or a fill turn's start. */
const ended = new WeakMap<WebContents, number>();
const actingOn = new WeakMap<WebContents, number>();
// The tabs the agent drives, each with the watch that drives it, and each press that took a tab
// from the agent: such a press only takes it, as the owner chose on 2026-12-04.
const driven = new WeakMap<WebContents, object>();
const taking = new WeakSet<object>();
// An act on one tab can make its page send the form of another one whose scripts it reaches, as one
// it opened or one of its domain. So no press made before the latest act that may reach it counts.
const acts = actMarks({ domainsOf, groupOf, holding });

/** A press the phone makes in a page, from when it is sent until Electron told of it or never will. */
interface Coming {
  readonly type: PhonePress;
  /** What it counts as once the page heard it. */
  press: Press | undefined;
}
export type PhonePress = "mouseDown" | "keyDown";
// The presses of the phone's on their way to each page, which Electron has not told of yet.
const coming = new WeakMap<WebContents, Set<Coming>>();

/** The press of the phone's that Electron tells of now as an input of `type`, if it is one. */
function comes(page: WebContents, type: string): Coming | undefined {
  const all = coming.get(page);
  const first = [...(all ?? [])].find((one) => one.type === type);
  if (first !== undefined) all?.delete(first);
  return first;
}

/** A pressed button or key is the person's. Moving the pointer, or the wheel to read, is not. */
export const presses = (type: string): boolean => type === "mouseDown" || type === "keyDown";

/**
 * An input of a page. keys.ts keeps a key pressed elsewhere from it, and the app keeps its own
 * shortcuts from it, before anything here hears the input.
 */
export interface Heard {
  readonly defaultPrevented: boolean;
}

/** What an input is: its type, and for a key which one. */
export interface Seen {
  readonly type: string;
  readonly key?: string;
}

/**
 * Whether a key is a shortcut of the app's menu that changes nothing in the page, such as the
 * zoom's. The page hears it, but the person asked the app for something with it.
 */
export type MenuOnly = (key: Input) => boolean;

/** The keys that do nothing alone. */
export const MODIFIERS: ReadonlySet<string> = new Set([
  "Shift",
  "Control",
  "Alt",
  "AltGraph",
  "Meta",
  "CapsLock",
  "Fn",
]);

/**
 * Whether an input `event` is a press that reaches the page. Cmd or its like alone is none: a
 * shortcut of the app's starts with it, and with another key or a click, that press tells.
 */
export const pressesIn = (event: Heard, { type, key = "" }: Seen): boolean =>
  !event.defaultPrevented && presses(type) && !MODIFIERS.has(key);

/** Whether an act of the agent's runs now on `page`, or on one whose scripts may reach it. */
export const agentActing = (page: WebContents): boolean => acts.runs(page);

/** What `page` and its frames show changed, so what the agent did there may reach other pages. */
export const reachChanged = (page: WebContents): void => acts.changed(page);

/** The agent acts on `page` in the frames at `addresses` from now on, so what it does stays there too. */
export const actsInFrames = (page: WebContents, addresses: readonly string[]): void =>
  acts.inside(page, noteFrames(page, addresses));

/** The addresses of `frame` and of each one around it, but the page's own. */
const addressesFrom = (frame: WebFrameMain | null): readonly string[] => {
  const parent = frame === null || frame.isDestroyed() ? null : frame.parent;
  return frame === null || parent === null ? [] : [frame.url, ...addressesFrom(parent)];
};

/** An act can move the focus into a frame, as Tab does, and that frame's scripts hear of it. */
function actsAtFocus(page: WebContents): void {
  const addresses = page.isDestroyed() ? [] : addressesFrom(page.focusedFrame);
  if (addresses.length > 0) actsInFrames(page, addresses);
}

/** Whether an act of the agent's runs on `page` now. */
export const agentActsOn = (page: WebContents): boolean => (actingOn.get(page) ?? 0) > 0;

// The inputs the relay sends to each page now, for Playwright.
const sending = new WeakMap<WebContents, Set<SentInput>>();

/** Sends `page` the `input` of Playwright's, which Chromium has heard once `send` ends. */
export async function sendsInput<A>(
  page: WebContents,
  input: SentInput,
  send: () => Promise<A>,
): Promise<A> {
  const inputs = sending.get(page) ?? new Set();
  sending.set(page, inputs.add(input));
  try {
    return await send();
  } finally {
    inputs.delete(input);
  }
}

/**
 * Whether a press `page` hears now is one an act of the agent's sends. An act that only waits for
 * its element sends none, so a press then is the person's.
 */
export const agentPresses = (page: WebContents): boolean =>
  agentActsOn(page) && (sending.get(page)?.size ?? 0) > 0;

/**
 * Whether the input `page` hears now is one an act of the agent's sends, by its kind, its key and
 * its place, as the person's own can come while the agent's is under way.
 */
export const agentSends = (page: WebContents, heard: HeardInput): boolean =>
  agentActsOn(page) && [...(sending.get(page) ?? [])].some((input) => isSentAs(input, heard));

// How many times the person points at a field of each page now.
const pointedAt = new WeakMap<WebContents, number>();

/**
 * The person points at a field of `page` until what this returns runs. The app takes their presses
 * from the page meanwhile, and one that reached it all the same counts for no form the page sends,
 * nor does one they made before.
 */
export function personPoints(page: WebContents): () => void {
  endPresses(page);
  pointedAt.set(page, (pointedAt.get(page) ?? 0) + 1);
  let over = false;
  return () => {
    if (over) return;
    over = true;
    pointedAt.set(page, (pointedAt.get(page) ?? 1) - 1);
  };
}

const isPointedAt = (page: WebContents): boolean => (pointedAt.get(page) ?? 0) > 0;

/**
 * Runs `move`, a step of the agent's on `page` such as opening one there, which sends no input. In
 * each page it may reach, a press before it no longer counts and none while it runs is noted, so
 * what such a page sends needs a new press.
 */
export async function agentMoves<A>(page: WebContents, move: () => Promise<A>): Promise<A> {
  const ends = acts.starts(page);
  try {
    return await move();
  } finally {
    try {
      actsAtFocus(page);
    } finally {
      ends();
    }
  }
}

/** Runs `act` as the agent's on `page`, as `agentMoves` does, and the input it sends is the act's. */
export async function asAgent<A>(page: WebContents, act: () => Promise<A>): Promise<A> {
  actingOn.set(page, (actingOn.get(page) ?? 0) + 1);
  try {
    return await agentMoves(page, act);
  } finally {
    actingOn.set(page, (actingOn.get(page) ?? 1) - 1);
  }
}

// How often each tab changed hands, by the person's Hand back or the start of the agent's turn.
const turns = new WeakMap<WebContents, number>();
const nextTurn = (page: WebContents) => void turns.set(page, turnsOf(page) + 1);

/** How often `page` changed hands, which makes an input of the phone's from before it an old one. */
export const turnsOf = (page: WebContents): number => turns.get(page) ?? 0;

function endPresses(page: WebContents): void {
  pressed.delete(page);
  ended.set(page, (ended.get(page) ?? 0) + 1);
}

/**
 * The agent drives `page` from now, under the watch `by`, as after Hand back: a press the person
 * made before no longer counts, as the owner chose on 2026-12-04.
 */
export function agentDrivesPresses(page: WebContents, by: object): void {
  driven.set(page, by);
  nextTurn(page);
  endPresses(page);
}

/**
 * The person's Hand back of `page`: a press they made before it no longer counts, from that
 * moment, before the agent's turn drives the tab, as the owner chose on 2026-12-04.
 */
export function personHandsBack(page: WebContents): void {
  nextTurn(page);
  endPresses(page);
}

/**
 * The watch `by` drives `page` no more: the person took it, by `press` when a press of theirs
 * took it, which then counts for no form.
 */
export function personTakes(page: WebContents, by: object, press?: object): void {
  if (driven.get(page) === by) driven.delete(page);
  if (press !== undefined) taking.add(press);
}

/**
 * Notes, from now on, the time `now` gives for each press of the person's in `page`. A press while
 * an act runs on a page that may reach it is not noted, as that one may send its form. Nor is the
 * press that takes the tab from the agent, which the watch of who drives it may hear first, nor
 * any while the person points at a field, nor a key that is the menu's alone.
 */
export function watchPresses(
  page: WebContents,
  now: () => number,
  menuOnly: MenuOnly = () => false,
): void {
  const input = (event: Heard, seen: Seen) => {
    const remote = comes(page, seen.type);
    if (!pressesIn(event, seen) || isPointedAt(page)) return;
    if (driven.has(page) || taking.has(seen) || agentActing(page)) return;
    const press = { at: now(), acts: acts.now() };
    if (remote !== undefined) {
      remote.press = press;
      return;
    }
    pressed.set(page, press);
    personActs(page);
  };
  page.on("before-mouse-event", input);
  page.on("before-input-event", (event, key) => {
    // One the phone sent is on its way no more, as Electron told of it.
    if (menuOnly(key)) comes(page, key.type);
    else input(event, key);
  });
  // What the agent did to a page goes on with it to the domain it moves to.
  page.on("did-frame-navigate", () => reachChanged(page));
}

/** Whether the agent drives `page`, so the person's next press there only takes the tab. */
export const agentDrivesTab = (page: WebContents): boolean => driven.has(page);

/** The phone types in `page`: a press before the text counts no more, so the text sends no form. */
export function textEndsPresses(page: WebContents): void {
  endPresses(page);
}

/** An input of the phone's on its way. */
export interface PhoneSends {
  /** Whether the page heard it in time. */
  readonly heard: Promise<boolean>;
  /** Ends, or fails, once Electron told of the input or never will. */
  readonly done: Promise<unknown>;
}

/**
 * Presses in `page` for the person's phone by `send`, whose input Electron tells of as `type`.
 * Electron tells of an input before the page hears it, and of one the page never hears. So the
 * press waits here, and counts only once it was heard, with no Hand back, fill turn's start or
 * step of the agent's since. One that Electron tells of after the wait counts for nothing.
 */
export async function countsOnceHeard(
  page: WebContents,
  type: PhonePress,
  send: () => PhoneSends,
): Promise<"sent" | "unheard"> {
  const remote: Coming = { type, press: undefined };
  const all = coming.get(page) ?? new Set();
  coming.set(page, all.add(remote));
  const before = ended.get(page);
  const { heard, done } = send();
  void Promise.allSettled([done]).then(() => all.delete(remote));
  if (!(await heard)) return "unheard";
  const { press } = remote;
  if (press === undefined || acted(page, press.acts)) return "sent";
  if (ended.get(page) !== before) return "sent";
  pressed.set(page, press);
  personActs(page);
  return "sent";
}

/** Whether an act of the agent's that may reach `page` runs, or began or ended after `count`. */
const acted = (page: WebContents, count: number): boolean =>
  acts.runs(page) || acts.since(page, count);

/** Gives `page`, which `opener` opened, the opener's last press, so a form it posts there can leave. */
export function carryPress(opener: WebContents, page: WebContents): void {
  const last = pressed.get(opener);
  if (last !== undefined) pressed.set(page, last);
}

/** Gives `page`, which `opener` opened, what the agent did to the opener, whoever opened it. */
export const carryActs = (opener: WebContents, page: WebContents): void =>
  acts.carries(opener, page);

/**
 * Whether a form sent `since` ms after the person's last press may leave: the press is that recent,
 * and no act of the agent's that may reach the page runs or came since. A page that sends its form on
 * a timer, or on the agent's choice, sends none.
 */
export const postMayLeave = (since: number | undefined, agent: boolean): boolean =>
  !agent && since !== undefined && since >= 0 && since <= PRESS_COUNTS_MS;

/** Whether a form `page` sends at `at` may leave, by the person's last press in it. */
export function mayPost(page: WebContents, at: number): boolean {
  const last = pressed.get(page);
  // A press too old counts for nothing, so no page is looked at for it.
  if (last === undefined || !postMayLeave(at - last.at, false)) return false;
  return postMayLeave(at - last.at, acted(page, last.acts));
}

/**
 * Whether what no page owns, as a worker sends it, may leave at `at` for the person's last press in
 * `page`. Nobody can tell which page's scripts asked for it, so an act on any page ends the press.
 */
export function mayPostForWorker(page: WebContents, at: number): boolean {
  const last = pressed.get(page);
  return last !== undefined && postMayLeave(at - last.at, acts.anywhere(last.acts));
}

/** Whether the person pressed in `page` after `since`. */
export const pressedAfter = (page: WebContents, since: number): boolean =>
  (pressed.get(page)?.at ?? -Infinity) > since;

/**
 * Gives what to run when the person says OK to a question `page` asks in a box now. It counts as a
 * press, as the owner chose on 2026-12-22, only when a press of theirs counted as the box opened,
 * and no Hand back or fill turn's start there, nor an act of the agent's that may reach it, came since.
 */
export function pressOnOk(page: WebContents, now: () => number): () => void {
  const last = pressed.get(page);
  if (last === undefined || !mayPost(page, now())) return () => undefined;
  const over = ended.get(page);
  return () => {
    if (acted(page, last.acts) || ended.get(page) !== over) return;
    pressed.set(page, { at: now(), acts: acts.now() });
  };
}
