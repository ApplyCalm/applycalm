// Guarded selection for custom ARIA comboboxes on tested playbooks (React-Select, Greenhouse,
// Ashby, Lever). Opens only via focus, ArrowDown, or text filtering (never clicks an unverified
// container) and clicks only a verified non-submitting, non-sensitive [role="option"] inside a
// linked or single newly opened visible listbox. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import {
  collectVisibleListboxes,
  findLinkedListboxes,
  findLinkedTargets,
  type FocusNode,
  isConnected,
  isFocused,
  pickOptionElement,
  readLinkedIds,
} from "./combobox-page.ts";
import {
  handlesAreSensitive,
  isSafeOptionAncestors,
  isSafeOptionDescendants,
  isUnsafeOptionText,
  readAncestorLabelledBy,
  readAncestorLabels,
  readAncestorWritten,
  readOptionOwnWords,
} from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";
import { writtenOf } from "./written.ts";

export { type FocusNode, isFocused, isUnsafeOptionText };

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);
const DEBOUNCE_WAIT_MS = 500;
const POLL_SLICE_MS = 40;

/** Whether a combobox element is a text-like `<input>` that can safely accept `fill()`. */
export function isTextFillableInput(tag: string, type?: string): boolean {
  return tag.toLowerCase() === "input" && TEXT_INPUT_TYPES.has((type ?? "").toLowerCase());
}

export type ComboboxOutcome =
  | { readonly acted: true }
  | { readonly refused: "drawn_list" | "no_such_option" | "sensitive_field" };

interface ProbeResult {
  readonly element: ElementHandle | null;
  readonly status: unknown;
  readonly dispose: () => Promise<void>;
}

/** Waits on Node's timer (never page timers) and wakes immediately if `ended` aborts. */
function waitNodeSlice(ms: number, ended: AbortSignal): Promise<void> {
  if (ended.aborted || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      ended.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    ended.addEventListener("abort", onAbort, { once: true });
  });
}

async function resolveCandidateBoxes(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
): Promise<JSHandle<unknown[] | "ambiguous">> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0) return element.evaluateHandle(findLinkedListboxes, ids);
  if (!(await isFocused(element))) return before.evaluateHandle(() => []);
  const current = await element.evaluateHandle(collectVisibleListboxes);
  try {
    // Return "ambiguous" when multiple newly opened listboxes appear without aria-controls/owns
    // so revealOption skips further input and finishChoice closes them with Escape.
    return await current.evaluateHandle((now, prev) => {
      const added = now.filter((el) => !prev.includes(el));
      return added.length > 1 ? "ambiguous" : added;
    }, before);
  } finally {
    await current.dispose();
  }
}

async function probeOption(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
): Promise<ProbeResult> {
  const boxes = await resolveCandidateBoxes(element, before);
  try {
    const handle = await boxes.evaluateHandle(pickOptionElement, option);
    const found = handle.asElement();
    const status = found === null ? await handle.jsonValue() : "matched";
    return { element: found, status, dispose: () => handle.dispose() };
  } finally {
    await boxes.dispose();
  }
}

interface WaitState {
  readonly ended: AbortSignal;
  readonly stillAtWork: () => void;
}

async function waitAndReprobe(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
  state: WaitState,
): Promise<ProbeResult> {
  const deadline = Date.now() + DEBOUNCE_WAIT_MS;
  let probe = await probeOption(element, before, option);
  try {
    while (
      probe.element === null &&
      (probe.status === "no_listbox" || probe.status === "no_match")
    ) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      state.stillAtWork();
      await waitNodeSlice(Math.min(remaining, POLL_SLICE_MS), state.ended);
      state.stillAtWork();
      const next = await probeOption(element, before, option);
      await probe.dispose();
      probe = next;
    }
    return probe;
  } catch (error) {
    await probe.dispose();
    throw error;
  }
}

async function openTargetIsSensitive(
  element: ElementHandle,
  before: JSHandle<unknown[]> | undefined,
  control: Control,
): Promise<boolean> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0) {
    const targets = await element.evaluateHandle(findLinkedTargets, ids);
    try {
      return await handlesAreSensitive(targets, control);
    } finally {
      await targets.dispose();
    }
  }
  if (before === undefined) return false;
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
}

async function revealOption(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
  state: RevealState,
): Promise<{ readonly probe: ProbeResult; readonly filled: boolean }> {
  let probe = await probeOption(element, before, option);
  let filled = false;
  try {
    if (probe.element !== null) return { probe, filled };
    if (probe.status === "no_listbox") {
      state.stillAtWork();
      if (!(await isFocused(element))) return { probe, filled };
      await element.press("ArrowDown", { timeout: state.timeout });
      const next = state.fillable
        ? await probeOption(element, before, option)
        : await waitAndReprobe(element, before, option, state);
      await probe.dispose();
      probe = next;
    }
    if (
      probe.element === null &&
      state.fillable &&
      (probe.status === "no_listbox" || probe.status === "no_match")
    ) {
      if (await openTargetIsSensitive(element, before, state.control)) {
        await probe.dispose();
        return {
          probe: { element: null, status: "sensitive", dispose: () => Promise.resolve() },
          filled,
        };
      }
      state.stillAtWork();
      filled = true;
      await element.fill(option.trim(), { timeout: state.timeout });
      const next = await waitAndReprobe(element, before, option, state);
      await probe.dispose();
      probe = next;
    }
    return { probe, filled };
  } catch (error) {
    await probe.dispose();
    if (filled) await cleanupCombobox(element, { ...state, closeList: true, filled });
    throw error;
  }
}

interface CleanupState {
  readonly closeList: boolean;
  readonly filled: boolean;
  readonly previous: string;
  readonly timeout: number;
  readonly stillAtWork: () => void;
}

async function cleanupCombobox(element: ElementHandle, state: CleanupState): Promise<void> {
  // Restore text BEFORE pressing Escape so a searchable input's `input` listener does not reopen
  // the listbox after Escape closes it. Ignore detached/disabled DOM errors so refusals stay intact.
  if (state.filled) {
    state.stillAtWork();
    try {
      if ((await isConnected(element)) && (await element.isEditable()))
        await element.fill(state.previous, { timeout: state.timeout });
    } catch {
      state.stillAtWork();
    }
  }
  if (state.closeList || state.filled) {
    state.stillAtWork();
    try {
      if (await isFocused(element)) await element.press("Escape", { timeout: state.timeout });
    } catch {
      state.stillAtWork();
    }
  }
}

interface FinishState extends Omit<CleanupState, "closeList"> {
  readonly before: JSHandle<unknown[]>;
}

async function finishChoice(
  element: ElementHandle,
  control: Control,
  probe: ProbeResult,
  state: FinishState,
): Promise<ComboboxOutcome> {
  if (probe.element === null) {
    const sensitive =
      probe.status === "sensitive" ||
      (probe.status === "no_match" &&
        (await openTargetIsSensitive(element, state.before, control)));
    await cleanupCombobox(element, { ...state, closeList: probe.status !== "no_listbox" });
    if (sensitive) return { refused: "sensitive_field" };
    return probe.status === "no_match" ? { refused: "no_such_option" } : { refused: "drawn_list" };
  }
  const safeTree =
    (await probe.element.evaluate(isSafeOptionAncestors)) &&
    (await probe.element.evaluate(isSafeOptionDescendants));
  if (!safeTree) {
    await cleanupCombobox(element, { ...state, closeList: true });
    return { refused: "drawn_list" };
  }
  const optionTexts = await probe.element.evaluate(readOptionOwnWords);
  const ancestorLabels = await probe.element.evaluate(readAncestorLabels, true);
  const ancestorRefs = await probe.element.evaluate(readAncestorLabelledBy, false);
  const ancestorWritten = await readAncestorWritten(probe.element);
  const written = await writtenOf(probe.element, "option");
  const allGroups =
    ancestorLabels === null || ancestorRefs === null || ancestorWritten === "unread"
      ? undefined
      : [
          ...ancestorLabels,
          ...ancestorRefs,
          ...ancestorWritten,
          control.name,
          ...(control.groups ?? []),
        ];
  if (
    optionTexts === null ||
    allGroups === undefined ||
    written === "unread" ||
    isUnsafeOptionText(allGroups, optionTexts, written)
  ) {
    await cleanupCombobox(element, { ...state, closeList: true });
    return { refused: "sensitive_field" };
  }
  state.stillAtWork();
  try {
    await probe.element.click({ timeout: state.timeout });
    return { acted: true };
  } catch (error) {
    await cleanupCombobox(element, { ...state, closeList: true });
    throw error;
  }
}

/**
 * Selects `option` in a custom ARIA `combobox` by opening its listbox via focus, keyboard, or text
 * filtering and clicking the verified matching non-sensitive `[role="option"]`.
 */
export async function chooseCombobox(
  element: ElementHandle,
  control: Control,
  option: string,
  options: {
    readonly timeout: number;
    readonly ended: AbortSignal;
    readonly stillAtWork: () => void;
  },
): Promise<ComboboxOutcome> {
  options.stillAtWork();
  if (await openTargetIsSensitive(element, undefined, control))
    return { refused: "sensitive_field" };
  const fillable = isTextFillableInput(control.tag, control.type) && (await element.isEditable());
  const previous = fillable ? await element.inputValue() : "";
  // Capture pre-existing visible listboxes BEFORE focus so focus-opened listboxes are recognized.
  const before = await element.evaluateHandle(collectVisibleListboxes);
  try {
    options.stillAtWork();
    await element.focus();
    if (!(await isFocused(element))) return { refused: "drawn_list" };
    options.stillAtWork();
    const { probe, filled } = await revealOption(element, before, option, {
      ...options,
      control,
      fillable,
      previous,
    });
    try {
      return await finishChoice(element, control, probe, { ...options, before, filled, previous });
    } finally {
      await probe.dispose();
    }
  } finally {
    await before.dispose();
  }
}
