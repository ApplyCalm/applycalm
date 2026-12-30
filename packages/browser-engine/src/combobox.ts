// Guarded selection in a list the page draws, on any site the person confirmed. It opens the list
// only via focus, an arrow key, or text filtering (never clicks an unverified container) and clicks
// only a verified non-submitting, non-sensitive option of the list the field names, or of the one
// listbox that opened with it. What the page sends from then on waits for the person (held-step.ts).
// The pick is then read back, and one that did not hold is taken out.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import { agentUses } from "./box-owner.ts";
import { type CleanupState, cleanupCombobox, saysOpen, waitOf } from "./combobox-close.ts";
import {
  type Answer,
  answerNow,
  holdsPick,
  keptPick,
  lostPick,
  type Picked,
  sameAnswer,
  saidOf,
  showsNow,
  tookOut,
  typedStays,
} from "./combobox-kept.ts";
import { listsFor } from "./combobox-lists.ts";
import { openByKey } from "./combobox-keys.ts";
import { dispatchClick, type Press } from "./click.ts";
import { giveFocus } from "./focus.ts";
import { type HeldOn, heldStep, holdOn, stepHeard, untilLeft } from "./held-step.ts";
import { personsNow } from "./step.ts";
import {
  type Before,
  collectShown,
  findLinkedTargets,
  type FocusNode,
  isConnected,
  isFocused,
  readLinkedIds,
} from "./combobox-page.ts";
import {
  bothOffered,
  focusHeld,
  NOTHING_OFFERED,
  type Listed,
  type Offered,
  offeredIn,
  openedSince,
  type ProbeResult,
  probeOption,
  resolveCandidateBoxes,
  type WaitState,
  waitAndReprobe,
  waitNodeSlice,
} from "./combobox-probe.ts";
import {
  handlesAreSensitive,
  isUnsafeOptionText,
  optionRefusal,
  type OptionRefusal,
} from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";

export { type FocusNode, isFocused, isUnsafeOptionText };

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);

/** Whether a combobox element is a text-like `<input>` that can safely accept `fill()`. */
export function isTextFillableInput(tag: string, type?: string): boolean {
  return tag.toLowerCase() === "input" && TEXT_INPUT_TYPES.has((type ?? "").toLowerCase());
}

export type ComboboxOutcome =
  | { readonly acted: true }
  // A pressed option that opened a second list is `answer_not_kept`, with what that one offers.
  | ({ readonly refused: "no_such_option" | "answer_not_kept" } & Offered)
  | {
      readonly refused: OptionRefusal | "field_changed" | "answer_not_kept" | "focus_taken";
    };

// The lists that stood on the page before the field opened, and any part a field may name.
const STANDING = '[role~="listbox" i], [id]';

async function openTargetIsSensitive(
  element: ElementHandle,
  before: JSHandle<Before>,
  control: Control,
): Promise<boolean> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0) {
    const targets = await element.evaluateHandle(findLinkedTargets, { ids, before });
    try {
      return await handlesAreSensitive(targets, control);
    } finally {
      await targets.dispose();
    }
  }
  const boxes = await resolveCandidateBoxes(element, before);
  try {
    return (await boxes.evaluate((list) => Array.isArray(list)))
      ? await handlesAreSensitive(boxes, control)
      : false;
  } finally {
    await boxes.dispose();
  }
}

interface RevealState extends WaitState {
  readonly control: Control;
  readonly fillable: boolean;
  readonly previous: string;
  readonly timeout: number;
  readonly before: JSHandle<Before>;
  readonly stood: boolean;
  /** When the field took the focus, which may open its list. */
  readonly focused: number;
}

interface Revealed {
  readonly probe: ProbeResult;
  readonly filled: boolean;
  /** What the open list held before the words typed filtered it. */
  readonly offered: Listed;
}

// How long a list that just opened may take to draw its options.
const DRAWN_MS = 600;
const POLL_MS = 40;
// How long a list may take to ask its site for options once it opened or took words, as many wait
// for the typing to end. One that shows some at once would else ask for the rest during the hold.
const ASKS_MS = 400;

/** What the list holds as it opens, read again for a moment while it shows nothing. */
async function offeredAtFirst(element: ElementHandle, state: RevealState): Promise<Listed> {
  const deadline = Date.now() + DRAWN_MS;
  for (;;) {
    const offered = await offeredIn(element, state.before, state);
    if (offered.options.length > 0 || Date.now() >= deadline) return offered;
    await waitNodeSlice(POLL_MS, state.ended);
    state.stillAtWork();
  }
}

/** Whether a list is open and does not hold the option. */
const isMiss = (status: unknown) => status === "no_match" || status === "no_options";

async function revealOption(
  element: ElementHandle,
  option: string,
  state: RevealState,
): Promise<Revealed> {
  const { before } = state;
  let probe = await probeOption(element, before, option);
  let filled = false;
  let offered = NOTHING_OFFERED;
  let asked = state.focused;
  const readAgain = async (read: typeof probeOption | typeof waitAndReprobe) => {
    const next = await read(element, before, option, state);
    await probe.dispose();
    probe = next;
  };
  try {
    if (probe.element === null && probe.status === "no_listbox") {
      state.stillAtWork();
      if (!(await isFocused(element))) return { probe, filled, offered };
      state.stillAtWork();
      asked = await openByKey(element, state);
      await readAgain(probeOption);
    }
    // A list that takes no words may still be loading the options it opened with.
    if (probe.element === null && !state.fillable) await readAgain(waitAndReprobe);
    if (
      probe.element === null &&
      state.fillable &&
      (probe.status === "no_listbox" || isMiss(probe.status))
    ) {
      // The words typed next can filter every option away, so the open list is read first.
      offered = await offeredAtFirst(element, state);
      if (await openTargetIsSensitive(element, before, state.control)) {
        await probe.dispose();
        return {
          probe: { element: null, status: "sensitive", dispose: () => Promise.resolve() },
          filled,
          offered,
        };
      }
      state.stillAtWork();
      filled = true;
      await element.fill(option.trim(), waitOf(state));
      asked = Date.now();
      await readAgain(waitAndReprobe);
    }
    const asks = asked + ASKS_MS - Date.now();
    if (probe.element !== null && asks > 0) {
      await waitNodeSlice(asks, state.ended);
      state.stillAtWork();
      await readAgain(waitAndReprobe);
    }
    return { probe, filled, offered };
  } catch (error) {
    await probe.dispose();
    if (filled) await cleanupCombobox(element, { ...state, filled });
    throw error;
  }
}

// A page may draw an option anew under the pointer, as it lights it up, so each check starts again.
const MOST_DRAWN = 5;

interface FinishState extends CleanupState {
  readonly control: Control;
  readonly option: string;
  readonly offered: Listed;
  /** What the field showed before it opened. */
  readonly start: Answer;
}

async function finishChoice(
  element: ElementHandle,
  probe: ProbeResult,
  state: FinishState,
): Promise<ComboboxOutcome> {
  const { control } = state;
  if (probe.element === null) {
    const missed = isMiss(probe.status);
    const sensitive =
      probe.status === "sensitive" ||
      (missed && (await openTargetIsSensitive(element, state.before, control)));
    const found =
      missed && !sensitive ? await offeredIn(element, state.before, state) : NOTHING_OFFERED;
    const restored = await cleanupCombobox(element, state);
    if (!restored) return { refused: "field_changed" };
    // The key that opens most lists picks an option in some that stay closed.
    const picked = probe.status === "no_listbox" && !state.filled;
    if (picked && !sameAnswer(await showsNow(element, state.before), state.start))
      return { refused: "field_changed" };
    if (sensitive) return { refused: "sensitive_field" };
    // A page may close a list that the words typed left empty, after it showed what it holds.
    if (!missed && (probe.status !== "no_listbox" || state.offered.options.length === 0))
      return { refused: "drawn_list" };
    return { refused: "no_such_option", ...bothOffered(found, state.offered) };
  }
  return untilLeft<ComboboxOutcome, ComboboxOutcome>(
    state,
    (stillAtWork) => pickOption(element, probe, { ...state, stillAtWork }),
    { refused: "answer_not_kept" },
  );
}

type PickState = FinishState & { readonly held: HeldOn };

/** Picks the option `found` found, holding what the page sends from the pointer's move to it on. */
async function pickOption(
  element: ElementHandle,
  found: ProbeResult,
  state: FinishState,
): Promise<ComboboxOutcome> {
  const held = await holdOn(state.page, element);
  const picking = { ...state, held };
  try {
    state.stillAtWork();
    const reach = { trial: true, ...waitOf(state) };
    await heldStep(held, async () => found.element?.hover(reach));
    return await pressOption(element, found, picking);
  } catch (error) {
    await cleanupCombobox(element, picking);
    throw error;
  } finally {
    await stepHeard(state.page, state);
  }
}

/**
 * Presses the option `first` found, found again each time its page draws it anew meanwhile, and once
 * more when the press took out a pick the list already had.
 */
async function pressOption(
  element: ElementHandle,
  first: ProbeResult,
  state: PickState,
): Promise<ComboboxOutcome> {
  let done = await clickOption(element, first, state);
  let out = done === "taken_out";
  for (let tries = 1; typeof done === "string" && tries < MOST_DRAWN; tries += 1) {
    const next = await probeOption(element, state.before, state.option);
    try {
      done = await clickOption(element, next, state);
    } finally {
      await next.dispose();
    }
    out ||= done === "taken_out";
  }
  if (typeof done !== "string") return done;
  const restored = await cleanupCombobox(element, state);
  return { refused: restored && !out ? "drawn_list" : "field_changed" };
}

/** Checks the option and presses it, unless the page changed it since `probe` found it. */
async function clickOption(
  element: ElementHandle,
  { element: target, picked }: ProbeResult,
  state: PickState,
): Promise<ComboboxOutcome | "redrawn" | "taken_out"> {
  if (target === null || picked === undefined) return "redrawn";
  state.stillAtWork();
  const boxes = await resolveCandidateBoxes(element, state.before);
  try {
    const refused = await optionRefusal(target, { ...state, element }, boxes);
    if (refused !== undefined) {
      const restored = await cleanupCombobox(element, state);
      return { refused: restored ? refused : "field_changed" };
    }
    const listed = await offeredIn(element, state.before, state);
    const asked = { before: state.before, boxes, target, ...(await saidOf(target, state.before)) };
    const was = await answerNow(element, asked);
    const offered = [...listed.options, ...state.offered.options];
    const every = [...listed.every, ...state.offered.every];
    if (holdsPick(asked.words, was, heldSince(state, was), every))
      return await skipPick(element, state, { words: asked.words, every });
    state.stillAtWork();
    const press = (by: Press) => heldStep(state.held, () => target.evaluate(by, { picked, boxes }));
    if (!(await press(dispatchClick))) return "redrawn";
    const pressed = { ...state, was, offered, every, press };
    const { picked: kept, now } = await keptPick(element, asked, pressed);
    // Before a key that closes the list, as the tab is the person's once the page sent something.
    await stepHeard(state.page, state);
    if (kept !== undefined) return await endPick(element, state, kept);
    if (personsNow(state)) return { refused: "answer_not_kept" };
    if (tookOut(was, now)) return "taken_out";
    const inner = await openedSince(element, state.before, state, [listed, state.offered]);
    const back = await takeBack(element, state, now);
    return inner.options.length > 0 && "refused" in back && back.refused === "answer_not_kept"
      ? { ...back, ...inner }
      : back;
  } finally {
    await boxes.dispose();
  }
}

/** What the field showed at the start, less what the words typed in it cleared since. */
const heldSince = ({ start, filled }: PickState, was: Answer): Answer =>
  filled
    ? { ...start, value: "", texts: start.texts.filter((one) => was.texts.includes(one)) }
    : start;

/** Ends a pick the field already held, with the words typed taken out and its list closed. */
async function skipPick(
  element: ElementHandle,
  state: PickState,
  { words, every }: { readonly words: string; readonly every: readonly string[] },
): Promise<ComboboxOutcome> {
  if (personsNow(state)) return { acted: true };
  if (!(await cleanupCombobox(element, state))) return { refused: "field_changed" };
  const end = await showsNow(element, state.before);
  return holdsPick(words, { ...end, chosen: true }, end, every)
    ? { acted: true }
    : { refused: "field_changed" };
}

/**
 * Closes the list of a pick the field shows, as one with several picks stays open for the next,
 * takes out the words typed to find it, and reads the answer again, which either can clear.
 */
async function endPick(
  element: ElementHandle,
  state: PickState,
  { asked, was, now, proof }: Picked,
): Promise<ComboboxOutcome> {
  // The page may go to its next step with the pick, and the field with it.
  if (personsNow(state) || !(await isConnected(element))) return { acted: true };
  const filled = state.filled && typedStays(proof.words, { was, now }, state.option);
  if (!(await cleanupCombobox(element, { ...state, filled }))) return { refused: "field_changed" };
  await waitNodeSlice(POLL_MS, state.ended);
  const end = await answerNow(element, asked);
  const shown = filled ? { ...now, value: end.value } : now;
  return lostPick(proof.words, { was, now: shown, end }, proof.others, proof.every)
    ? takeBack(element, state, end)
    : { acted: true };
}

/** Takes out what a press left in the field that did not become its answer. */
async function takeBack(
  element: ElementHandle,
  state: PickState,
  now: Answer,
): Promise<ComboboxOutcome> {
  if (personsNow(state)) return { refused: "answer_not_kept" };
  const filled = state.filled || now.value !== state.start.value;
  await cleanupCombobox(element, { ...state, filled });
  if (!(await isConnected(element))) return { refused: "field_changed" };
  const end = await showsNow(element, state.before);
  return { refused: sameAnswer(end, state.start) ? "answer_not_kept" : "field_changed" };
}

/** What stands on the page now, with the reader of its lists. */
async function listsBefore(element: ElementHandle, byWords: boolean): Promise<JSHandle<Before>> {
  const lists = await listsFor(element);
  try {
    return await element.evaluateHandle(collectShown, { lists, selector: STANDING, byWords });
  } finally {
    await lists.dispose();
  }
}

interface ChooseOptions extends WaitState, Pick<Before, "byWords"> {
  readonly timeout: number;
}

async function chooseFrom(
  element: ElementHandle,
  option: string,
  state: ChooseOptions & { readonly control: Control; readonly before: JSHandle<Before> },
): Promise<ComboboxOutcome> {
  const { control, before } = state;
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0 && (await openTargetIsSensitive(element, before, control)))
    return { refused: "sensitive_field" };
  const fillable = isTextFillableInput(control.tag, control.type) && (await element.isEditable());
  const holdsText = ["input", "textarea"].includes(control.tag.toLowerCase());
  const previous = holdsText ? await element.inputValue() : "";
  const start = await showsNow(element, before);
  const stood = await saysOpen(element);
  state.stillAtWork();
  agentUses(state.page);
  const focus = await giveFocus(element, state.stillAtWork);
  const focused = Date.now();
  if (focus === "none") return { refused: "drawn_list" };
  // A field may give the focus to the list it opened, where its keys then go.
  const inList = focus === "held" ? null : await focusHeld(element, before);
  await inList?.dispose();
  if (focus === "taken" && inList === null) return { refused: "focus_taken" };
  state.stillAtWork();
  const { probe, ...revealed } = await revealOption(element, option, {
    ...state,
    fillable,
    previous,
    stood,
    focused,
  });
  try {
    return await finishChoice(element, probe, {
      ...state,
      option,
      previous,
      start,
      stood,
      ...revealed,
    });
  } finally {
    await probe.dispose();
  }
}

/**
 * Selects `option` in a list the page draws for `element`, a combobox or a button that opens a list
 * box, by opening it via focus, keyboard, or text filtering and clicking the verified matching
 * non-sensitive option. It answers `acted` once the field shows the option.
 */
export async function chooseCombobox(
  element: ElementHandle,
  control: Control,
  option: string,
  options: ChooseOptions,
): Promise<ComboboxOutcome> {
  options.stillAtWork();
  // What stands on the page is read BEFORE focus so a list that focus opens is recognized.
  const before = await listsBefore(element, options.byWords);
  try {
    return await chooseFrom(element, option, { ...options, control, before });
  } finally {
    await before.dispose();
  }
}
