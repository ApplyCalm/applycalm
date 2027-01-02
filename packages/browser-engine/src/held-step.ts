// Holds what a page sends once the agent picks an answer in it, for each step of the pick
// (agent-press.ts), as the owner chose for every list on 2026-12-22. A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import {
  agentPressed,
  fileHeld,
  keepsTyped,
  MOST_MS,
  type PressedForm,
  type PressKind,
  pressSettled,
  talksBySocket,
  triedIn,
} from "./agent-press.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { loadHeld } from "./held.ts";
import { PersonsTab } from "./owner.ts";
import { answersIn, type FormAnswers, formOf } from "./pressed-form.ts";
import { agentActsOn, asAgent } from "./presses.ts";
import { reachedFrom } from "./reach.ts";
import { personsNow, pressEnded } from "./step.ts";
import { type FormRead, formRead, holdsOf, tellsOf } from "./whole-form.ts";
import { type Kit, kitOnPage } from "./written.ts";

// A request reaches the hold a moment after the press, and the agent's next act ends the hold.
const HEARD_MS = 250;
const MOST_HEARD_MS = 3000;
const POLL_MS = 50;

type Working = Pick<WaitState, "ended" | "stillAtWork">;

/** The page a pick is held on, and what a form it sends can carry in its address. */
export interface HeldOn {
  readonly page: WebContents;
  readonly form: PressedForm | null;
  /** What the page's fields held, when the step gives it a file (agent-press.ts). */
  readonly file?: PressKind["file"];
  /** Whether `file` is what the form the agent types in holds, and no file was given. */
  readonly typed?: boolean;
  /** What the page holds beside the answer the step gives (agent-press.ts). */
  readonly answered?: PressKind["answered"];
  /** What the field answers that the step leaves (agent-press.ts). */
  readonly leaves?: PressKind["leaves"];
  /** When the typing began that the step goes on with (agent-press.ts). */
  readonly since?: PressKind["since"];
}

/**
 * Starts the hold on `page` before the page is read for it, then reads the form of `field` and the
 * one the act leaves, which may go once its field loses the focus.
 */
export async function holdOn(page: WebContents, field: ElementHandle): Promise<HeldOn> {
  agentPressed(page, Date.now(), { answers: true, picks: true, form: null }, reachedFrom(page));
  const last = await lastForm(page, field);
  const answered = await answeredBeside(page, field);
  const own = await formOf(field, false);
  if (last === undefined || own === null) return { page, form: own, answered };
  return { page, form: last && { ...own, names: [...own.names, ...last.names] }, answered };
}

/**
 * Starts the hold on `page` as `holdOn` does, for a file that `field` gets: only what carries the
 * form then waits.
 */
export async function holdOnFile(page: WebContents, field: ElementHandle): Promise<HeldOn> {
  agentPressed(page, Date.now(), { answers: true, form: null, file: null }, reachedFrom(page));
  const answered = await answeredBeside(page, field);
  const file = await answersIn(field);
  return { page, form: file && { names: file.names }, file, answered };
}

/**
 * Runs `step`, holding from its start what the page sends. Each step of a pick starts the hold
 * again, as it ends on a page that was quiet for long, such as one that keeps an option covered.
 */
export async function heldStep<A>(
  { page, form, file, typed = false, answered, leaves, since }: HeldOn,
  step: () => Promise<A>,
): Promise<A> {
  const kind = file === undefined ? { picks: true, form } : { form, file, typed, leaves, since };
  agentPressed(page, Date.now(), { answers: true, ...kind, answered }, reachedFrom(page));
  // Playwright waits for the load a step led to, whose form takes the draft its page sent with it.
  return pressEnded(page, step(), (from) => loadHeld(page, from));
}

/**
 * Runs `pick`, or gives `left` once a load it led to waits for the person, as the page answers no
 * read until then. What is left of the pick then finds that the tab is the person's.
 */
export async function untilLeft<A, B>(
  { page, stillAtWork }: Pick<WaitState, "page" | "stillAtWork">,
  pick: (stillAtWork: () => void) => Promise<A>,
  left: B,
): Promise<A | B> {
  const from = Date.now();
  let leaves = false;
  const picking = pick(() => {
    if (leaves) throw new PersonsTab();
    stillAtWork();
  });
  const ended = picking.then(
    () => true,
    () => true,
  );
  while (!(await Promise.race([ended, setTimeout(POLL_MS, false)]))) {
    leaves = loadHeld(page, from);
    if (leaves) return left;
  }
  return picking;
}

/**
 * Waits until the agent's moves on `page` are over. The one that made a page go away hears of that a
 * moment later, and counts as the agent's until then. No stop cuts this wait short, as the form that
 * waits stops the act by itself.
 */
export async function movesOver(page: WebContents): Promise<void> {
  while (agentActsOn(page)) await setTimeout(POLL_MS);
}

/**
 * Waits for what the page sends right after a held step, as the agent's next act ends the hold, and for
 * `most` at the longest.
 */
export async function stepHeard(
  page: WebContents,
  state: Working,
  most = MOST_HEARD_MS,
): Promise<void> {
  const deadline = Date.now() + most;
  while (Date.now() < deadline && !pressSettled(page, Date.now(), HEARD_MS)) {
    if (personsNow(state)) break;
    await waitNodeSlice(POLL_MS, state.ended);
  }
}

/**
 * Runs `change`, the agent's own input that sets what `field` answers, and waits for what the page
 * sends for it, also when the change fails halfway. A press of the person's during that wait still
 * takes the tab. `hold` starts it.
 */
export async function heldChange<A>(
  field: ElementHandle,
  { page, ...state }: Working & { readonly page: WebContents },
  change: () => Promise<A>,
  hold = holdOn,
): Promise<A> {
  const on = await hold(page, field);
  state.stillAtWork();
  try {
    return await heldStep(on, () => asAgent(page, change));
  } finally {
    await stepHeard(page, state);
  }
}

/**
 * Waits until the page has all it asked for since the agent's last steps, as its answer may make it
 * send, and for as long as a hold lasts at most. The next step may hold less than these did.
 */
export const allHeard = (page: WebContents, state: Working): Promise<void> =>
  stepHeard(page, state, MOST_MS);

/** Whether `page`, or one its scripts reach, can say anything over a socket, which nothing holds. */
const unheld = (page: WebContents): boolean => [page, ...reachedFrom(page)].some(talksBySocket);

/**
 * Runs `press` on a part of the calendar of `field`, and holds what the page sends as for a button
 * that answers nothing (agent-press.ts): a send to an address of its saves waits too. What the page
 * still asks for an earlier press counts for this one as well, as in a pick. Gives whether it was
 * pressed. `press` calls `stamp` right before the press, as what it reads before may last longer
 * than a hold does. That is false on a page that nothing holds, where nothing is pressed.
 */
export async function heldPress(
  field: ElementHandle,
  { page, ...state }: Working & { readonly page: WebContents },
  press: (stamp: () => boolean) => Promise<boolean>,
): Promise<boolean> {
  if (unheld(page)) return false;
  // Reading the form runs in the page, which can send as it is read, so the hold starts before.
  agentPressed(page, Date.now(), { picks: true, form: null }, reachedFrom(page));
  const last = await lastForm(page, field);
  const own = await formOf(field, false);
  state.stillAtWork();
  const names = [...(own?.names ?? []), ...(last?.names ?? [])];
  const form = own === null || last === null ? null : { ...own, names };
  const stamp = () => {
    if (unheld(page)) return false;
    agentPressed(page, Date.now(), { picks: true, form }, reachedFrom(page));
    return true;
  };
  try {
    return await pressEnded(
      page,
      asAgent(page, () => press(stamp)),
      (from) => loadHeld(page, from),
    );
  } finally {
    await stepHeard(page, state);
  }
}

/** A field the agent typed in, kept beyond the act that typed in it. */
interface TypedIn {
  readonly field: ElementHandle;
  /** Whether the connection the field was read over still stands. */
  readonly connected: () => boolean;
}

// The field the agent typed in last on each page. Its page may hear of the answer only once the
// focus leaves the field, which a later act does.
const typedLastOn = new WeakMap<WebContents, TypedIn>();
// What the agent typed on each page that tells a form from another, also where the page has since
// taken the field away.
const typedOn = new WeakMap<WebContents, Set<string>>();
// The pages where the agent chose in a list the page draws, whose pick may show in no field.
const drawnOn = new WeakSet<WebContents>();
const followed = new WeakSet<WebContents>();

/** Forgets what the agent typed on `page` once it shows another document. */
function followTyped(page: WebContents): void {
  if (followed.has(page)) return;
  followed.add(page);
  page.on("did-navigate", () => {
    typedLastOn.delete(page);
    typedOn.delete(page);
    drawnOn.delete(page);
  });
}

async function typedIn(field: ElementHandle): Promise<TypedIn | undefined> {
  const browser = (await field.ownerFrame())?.page().context().browser();
  const kept = (await field.evaluateHandle((node) => node)).asElement();
  return kept === null
    ? undefined
    : { field: kept, connected: () => browser?.isConnected() === true };
}

/** Keeps `typed` as the field typed in last on `page`, until the page shows another document. */
async function keepTyped(page: WebContents, typed: TypedIn): Promise<void> {
  const before = typedLastOn.get(page);
  typedLastOn.set(page, typed);
  await before?.field.dispose();
}

/**
 * What `read` tells of a form, or null when it fails while the form's page still `answers` or is not
 * `connected` any more: such a form may be whole. A page that is gone hears of no answer, so its form
 * is undefined.
 */
export const unlessGone = <A>(
  read: () => Promise<A | null>,
  answers: () => Promise<unknown>,
  connected: () => boolean,
): Promise<A | null | undefined> =>
  read().catch(() =>
    answers().then(
      () => null,
      () => (connected() ? undefined : null),
    ),
  );

/** The form typed in last on `page`, when an act on `next` can take the focus from its field. */
async function lastForm(
  page: WebContents,
  next?: ElementHandle,
): Promise<FormRead | null | undefined> {
  const last = typedLastOn.get(page);
  if (last === undefined) return undefined;
  const { field, connected } = last;
  // A field of another frame can't be compared with this one, so it is another.
  const same = await field
    .evaluate((node, other) => node === other, next ?? null)
    .catch(() => false);
  if (same) return undefined;
  const read = await unlessGone(
    () => formRead(field, null),
    () => field.evaluate(() => true),
    connected,
  );
  // Nothing reads this field any more, and the act it is asked for takes the focus from it.
  if (!connected()) typedLastOn.delete(page);
  return read;
}

/** What `read` tells of a form that has all it requires (whole-form.ts), or null when unread. */
const wholeOf = (read: FormRead | null | undefined): FormAnswers | null | undefined =>
  read && (read.whole ? tellsOf(read) : undefined);

const wholeLast = async (page: WebContents, next?: ElementHandle) =>
  wholeOf(await lastForm(page, next));

/** What the page of `field`, whose form is `read`, holds beside what `field` answers, or null. */
async function besideOf(
  page: WebContents,
  field: ElementHandle,
  read: FormRead,
): Promise<FormAnswers | null> {
  const all = await answersIn(field).catch(() => null);
  if (all === null) return null;
  const values = [...all.values, ...read.others, ...(typedOn.get(page) ?? [])];
  return {
    names: [...new Set([...all.names, ...read.names])],
    values: [...new Set(values)].filter((one) => one.trim() !== read.text),
  };
}

/**
 * What `page` holds beside the answer the agent gives in `next` (agent-press.ts), or null when any
 * of it is unread or nothing but that answer tells of the form. It is asked of no page whose site
 * took no answer typed, as nothing there is weighed by it.
 */
export async function answeredBeside(
  page: WebContents,
  next: ElementHandle,
): Promise<FormAnswers | null> {
  if (!keepsTyped(page)) return null;
  const last = await lastForm(page, next);
  const own = await formRead(next, null).catch(() => null);
  if (last === null || own === null || own.others.length === 0) return null;
  const beside = await besideOf(page, next, own);
  return last === undefined ? beside : both(beside, holdsOf(last));
}

/**
 * What tells a page's form, `read`, from the one answer typed in `field` as the agent leaves it, or
 * null when nothing does. The answer may go alone while the form shows another in words, or shows
 * none at all and marks one it misses. In any other form it may be all that can be read of it.
 */
async function toldOnLeaving(
  page: WebContents,
  field: ElementHandle,
  read: FormRead,
): Promise<FormAnswers | null> {
  const alone = read.open && !read.answered && !drawnOn.has(page);
  if (read.others.length === 0 && !alone) return null;
  const beside = await besideOf(page, field, read);
  return beside && { ...beside, values: [...beside.values, ...read.unpicked] };
}

/** The hold of a form with all it requires, whose `file` was read. */
const wholeOn = (page: WebContents, file: FormAnswers | null): HeldOn => ({
  page,
  form: file && { names: file.names },
  file,
  typed: true,
});

/** What two forms hold together, or null when one of them was not read. */
const both = (one: FormAnswers | null, other: FormAnswers | null): FormAnswers | null =>
  one &&
  other && {
    names: [...new Set([...one.names, ...other.names])],
    values: [...one.values, ...other.values],
    typed: [...(one.typed ?? []), ...(other.typed ?? [])],
  };

/** What tells of either of two forms, where one or none may have all it requires. */
const either = (one: FormAnswers | null | undefined, other: FormAnswers | null | undefined) =>
  one === undefined ? other : other === undefined ? one : both(one, other);

/** Whether `field` holds `text`, also when it can't be read. */
const mayHold = (field: ElementHandle, text: string): Promise<boolean> =>
  field.inputValue({ timeout: HEARD_MS }).then(
    (value) => value === text,
    () => true,
  );

/**
 * Runs `change`, the agent's typing of `text` in `field`. A page may send its form by itself once
 * it has all it requires, so a request that carries the form then waits. Until then the page may
 * save as it likes.
 */
export async function typedChange<A>(
  field: ElementHandle,
  text: string,
  working: Working & { readonly page: WebContents },
  change: () => Promise<A>,
): Promise<A> {
  const { page } = working;
  const [last, read] = [await wholeLast(page, field), await formRead(field, text)];
  const own = wholeOf(read);
  const typed = await typedIn(field);
  // The typing may go on after the hold has ended, so it lets the field go itself once it begins.
  let begun = false;
  let keeps = false;
  followTyped(page);
  const holds = () =>
    typedOn.set(page, new Set([...(typedOn.get(page) ?? []), ...(read?.own ?? [])]));
  // A field that took no text leaves the focus where it was.
  const types = async () => {
    begun = true;
    try {
      const done = await change();
      if (typed !== undefined) {
        keeps = true;
        await keepTyped(page, typed);
      }
      holds();
      return done;
    } catch (cause) {
      if (await mayHold(field, text)) holds();
      throw cause;
    } finally {
      if (!keeps) await typed?.field.dispose();
    }
  };
  const file = either(last, own);
  try {
    if (file !== undefined)
      return await heldChange(field, working, types, async () => wholeOn(page, file));
    working.stillAtWork();
    return await asAgent(page, types);
  } finally {
    if (!begun) await typed?.field.dispose();
  }
}

/**
 * Runs `move`, which gives `field` the focus or takes it with no text typed, as `typedChange` runs the
 * typing of `text` there: a page may send its form for either once it has all it requires, as it
 * stands or with that text. What waited for the step before this one waits on, and with `since` what
 * the page asked from then on counts for this one.
 */
export async function focusChange<A>(
  field: ElementHandle,
  text: string,
  working: Working & Pick<HeldOn, "page" | "since">,
  move: () => Promise<A>,
): Promise<A> {
  const { page, since } = working;
  const before = fileHeld(page, Date.now());
  const own = either(wholeOf(await formRead(field, null)), wholeOf(await formRead(field, text)));
  const file = either(before, own);
  if (file !== undefined)
    return heldChange(field, working, move, async () => ({ ...wholeOn(page, file), since }));
  working.stillAtWork();
  return asAgent(page, move);
}

/** Runs `leave`, which takes the focus from a field, while what `on` tells of waits. */
async function heldLeave<A>(on: HeldOn, working: Working, leave: () => Promise<A>): Promise<A> {
  try {
    return await heldStep(on, leave);
  } finally {
    await stepHeard(on.page, working);
  }
}

/**
 * Runs `act`, a key press that may take the focus from the field the agent typed in last, while
 * what carries the form of that field waits once the form has all it requires. A press that leaves
 * the focus in the field it is on names that field as `stays`.
 */
export async function leftChange<A>(
  working: Working & { readonly page: WebContents },
  act: () => Promise<A>,
  stays?: ElementHandle,
): Promise<A> {
  const file = await wholeLast(working.page, stays);
  working.stillAtWork();
  return file === undefined ? act() : heldLeave(wholeOn(working.page, file), working, act);
}

/** Whether the focus of the page of `node` is on it or in it, or can't be told. */
function focusOnPage(node: unknown, { call, state }: Kit): boolean {
  let active = call("Document", "activeElement", call("Node", "ownerDocument", node));
  for (let steps = 0; steps < 64 && active !== null && active !== undefined; steps += 1) {
    if (active === node) return true;
    active = call("ShadowRoot", "activeElement", call("Element", "shadowRoot", active));
  }
  return state.unread;
}

/** Whether `field` may have the focus of its page, also when it can't be read. */
async function mayHaveFocus(field: ElementHandle): Promise<boolean> {
  try {
    const kit = await field.evaluateHandle(kitOnPage);
    try {
      return await field.evaluate(focusOnPage, kit);
    } finally {
      await kit.dispose();
    }
  } catch {
    // What can't be asked may still hold it.
    return true;
  }
}

/** Takes the focus from `field`, by the browser's own call. */
export async function blur(field: ElementHandle): Promise<void> {
  const kit = await field.evaluateHandle(kitOnPage);
  try {
    await field.evaluate((node, { call }: Kit) => void call("HTMLElement", "blur", node), kit);
  } finally {
    await kit.dispose();
  }
}

/** Takes the focus from the field `last`, or gives it to `next` once nothing reaches that field. */
const leaves = (page: WebContents, last: TypedIn, next: ElementHandle) => () =>
  asAgent(page, () => (last.connected() ? blur(last.field) : next.focus()));

/**
 * Takes the focus from the field the agent typed in last, for a choice in the list `next` that the page
 * draws, which lasts too long to hold as one step.
 */
export async function leaveForList(
  working: Working & { readonly page: WebContents },
  next: ElementHandle,
): Promise<void> {
  const { page } = working;
  followTyped(page);
  drawnOn.add(page);
  const last = typedLastOn.get(page);
  const file = await wholeLast(page, next);
  working.stillAtWork();
  if (last === undefined || file === undefined) return;
  await heldLeave(wholeOn(page, file), working, leaves(page, last, next));
}

/**
 * Takes the focus from the field the agent typed in last, before an act on `next` of another kind. A
 * page may save an answer only once its field is left, which is no doing of the act. All but that
 * answer waits meanwhile. Gives whether something was stopped, or nothing when no field was left. An
 * act that leaves `next` too, where it is that very field, says so by `itself`.
 */
export async function leaveLast(
  working: Working & { readonly page: WebContents },
  next: ElementHandle,
  itself = false,
): Promise<"goesOn" | "stopped" | undefined> {
  const { page } = working;
  const last = typedLastOn.get(page);
  if (last === undefined) return undefined;
  working.stillAtWork();
  // Reading the form runs in the page, which can send as it is read, so the hold starts before.
  agentPressed(page, Date.now(), { answers: true, form: null }, reachedFrom(page));
  const read = await lastForm(page, itself ? undefined : next);
  // A field left before has nothing more to tell.
  if (read === undefined || !(await mayHaveFocus(last.field))) return undefined;
  const tells = read && (await toldOnLeaving(page, last.field, read));
  // The person may have taken the tab while the page was read.
  working.stillAtWork();
  const tried = triedIn(page);
  const from = Date.now();
  const on = { ...wholeOn(page, tells), leaves: read?.text ?? "" };
  await heldLeave(on, working, leaves(page, last, next));
  // A page that goes away with its form answers nothing more until the person says what becomes of it.
  if (loadHeld(page, from)) throw new PersonsTab();
  working.stillAtWork();
  return tried || triedIn(page) ? "stopped" : "goesOn";
}
