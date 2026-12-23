// Holds what a page sends once the agent picks an answer in it, for each step of the pick
// (agent-press.ts), as the owner chose for every list on 2026-12-22. A change here is the owner's to
// read line by line (AGENTS.md, rule 28).
import { setTimeout } from "node:timers/promises";
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { agentPressed, type PressedForm, type PressKind, pressSettled } from "./agent-press.ts";
import { waitNodeSlice, type WaitState } from "./combobox-probe.ts";
import { loadHeld } from "./held.ts";
import { PersonsTab } from "./owner.ts";
import { answersIn, type FormAnswers, formOf } from "./pressed-form.ts";
import { asAgent } from "./presses.ts";
import { reachedFrom } from "./reach.ts";
import { personsNow, pressEnded } from "./step.ts";
import { wholeForm } from "./whole-form.ts";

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
}

/**
 * Starts the hold on `page` before the page is read for it, then reads the form of `field` and the
 * one the act leaves, which may go once its field loses the focus.
 */
export async function holdOn(page: WebContents, field: ElementHandle): Promise<HeldOn> {
  agentPressed(page, Date.now(), { answers: true, picks: true, form: null }, reachedFrom(page));
  const left = await wholeLast(page, field);
  const own = await formOf(field, false);
  if (left === undefined || own === null) return { page, form: own };
  return { page, form: left && { ...own, names: [...own.names, ...left.names] } };
}

/**
 * Starts the hold on `page` as `holdOn` does, for a file that `field` gets: only what carries the
 * form then waits.
 */
export async function holdOnFile(page: WebContents, field: ElementHandle): Promise<HeldOn> {
  agentPressed(page, Date.now(), { answers: true, form: null, file: null }, reachedFrom(page));
  const file = await answersIn(field);
  return { page, form: file && { names: file.names }, file };
}

/**
 * Runs `step`, holding from its start what the page sends. Each step of a pick starts the hold
 * again, as it ends on a page that was quiet for long, such as one that keeps an option covered.
 */
export async function heldStep<A>(
  { page, form, file, typed = false }: HeldOn,
  step: () => Promise<A>,
): Promise<A> {
  const kind = file === undefined ? { picks: true, form } : { form, file, typed };
  agentPressed(page, Date.now(), { answers: true, ...kind }, reachedFrom(page));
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

/** Waits for what the page sends right after a held step, as the agent's next act ends the hold. */
export async function stepHeard(page: WebContents, state: Working): Promise<void> {
  const deadline = Date.now() + MOST_HEARD_MS;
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

/** A field the agent typed in, kept beyond the act that typed in it. */
interface TypedIn {
  readonly field: ElementHandle;
  /** Whether the connection the field was read over still stands. */
  readonly connected: () => boolean;
}

// The field the agent typed in last on each page. Its page may hear of the answer only once the
// focus leaves the field, which a later act does.
const typedLast = new WeakMap<WebContents, TypedIn>();
const followed = new WeakSet<WebContents>();

async function typedIn(field: ElementHandle): Promise<TypedIn | undefined> {
  const kept = (await field.evaluateHandle((node) => node)).asElement();
  const browser = (await field.ownerFrame())?.page().context().browser();
  return kept === null
    ? undefined
    : { field: kept, connected: () => browser?.isConnected() === true };
}

/** Keeps `typed` as the field typed in last on `page`, until the page shows another document. */
async function keepTyped(page: WebContents, typed: TypedIn): Promise<void> {
  const before = typedLast.get(page);
  typedLast.set(page, typed);
  if (!followed.has(page)) {
    followed.add(page);
    page.on("did-navigate", () => typedLast.delete(page));
  }
  await before?.field.dispose();
}

/**
 * What `read` tells of a form, or null when it fails while the form's page still `answers` or is not
 * `connected` any more: such a form may be whole. A page that is gone hears of no answer, so its form
 * is undefined.
 */
export const unlessGone = (
  read: () => Promise<FormAnswers | null | undefined>,
  answers: () => Promise<unknown>,
  connected: () => boolean,
): Promise<FormAnswers | null | undefined> =>
  read().catch(() =>
    answers().then(
      () => null,
      () => (connected() ? undefined : null),
    ),
  );

/**
 * What the form typed in last on `page` holds, once it has all it requires (whole-form.ts), when an
 * act on `next` can take the focus from its field.
 */
async function wholeLast(
  page: WebContents,
  next?: ElementHandle,
): Promise<FormAnswers | null | undefined> {
  const last = typedLast.get(page);
  if (last === undefined) return undefined;
  const { field, connected } = last;
  // A field of another frame can't be compared with this one, so it is another.
  const same = await field
    .evaluate((node, other) => node === other, next ?? null)
    .catch(() => false);
  if (same) return undefined;
  const whole = await unlessGone(
    () => wholeForm(field, null),
    () => field.evaluate(() => true),
    connected,
  );
  // Nothing reads this field any more, and the act it is asked for takes the focus from it.
  if (!connected()) typedLast.delete(page);
  return whole;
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
  };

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
  const [left, own] = [await wholeLast(page, field), await wholeForm(field, text)];
  const typed = await typedIn(field);
  // A field that took no text leaves the focus where it was.
  const types = async () => {
    const done = await change();
    if (typed !== undefined) await keepTyped(page, typed);
    return done;
  };
  const file = left === undefined ? own : own === undefined ? left : both(left, own);
  if (file !== undefined) return heldChange(field, working, types, async () => wholeOn(page, file));
  working.stillAtWork();
  return asAgent(page, types);
}

/** Runs `leave`, which takes the focus from a form that holds `file`, while what carries it waits. */
async function heldLeave<A>(
  working: Working & { readonly page: WebContents },
  file: FormAnswers | null,
  leave: () => Promise<A>,
): Promise<A> {
  try {
    return await heldStep(wholeOn(working.page, file), leave);
  } finally {
    await stepHeard(working.page, working);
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
  return file === undefined ? act() : heldLeave(working, file, act);
}

const blurs = (node: unknown): void => {
  if (typeof node !== "object" || node === null || !("blur" in node)) return;
  if (typeof node.blur === "function") Reflect.apply(node.blur, node, []);
};

/**
 * Takes the focus from the field the agent typed in last, for an act on `next` that lasts too long
 * to hold as one step, as a choice in a list the page draws does.
 */
export async function leaveLast(
  working: Working & { readonly page: WebContents },
  next: ElementHandle,
): Promise<void> {
  const last = typedLast.get(working.page);
  const file = await wholeLast(working.page, next);
  working.stillAtWork();
  if (last === undefined || file === undefined) return;
  const leave = () => (last.connected() ? last.field.evaluate(blurs) : next.focus());
  await heldLeave(working, file, () => asAgent(working.page, leave));
}
