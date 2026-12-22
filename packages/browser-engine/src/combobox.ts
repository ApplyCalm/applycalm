// Guarded selection for custom ARIA comboboxes on tested playbooks (React-Select, Greenhouse,
// Ashby, Lever). Opens only via focus, ArrowDown, or text filtering (never clicks an unverified
// container) and clicks only a verified non-submitting, non-sensitive [role="option"] inside a
// linked or single newly opened visible listbox. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import { dispatchClick } from "./click.ts";
import { asAgent } from "./presses.ts";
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
  | { readonly refused: "drawn_list" | "no_such_option" | "sensitive_field" | "field_changed" };

interface ProbeResult {
  readonly picked?: JSHandle<ReturnType<typeof pickOptionElement>>;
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
    const picked = await boxes.evaluateHandle(pickOptionElement, option);
    try {
      const handle = await picked.evaluateHandle((match) =>
        typeof match === "string" ? match : match.element,
      );
      const found = handle.asElement();
      const status = found === null ? await handle.jsonValue() : "matched";
      return {
        element: found,
        status,
        picked,
        dispose: async () => {
          await Promise.all([handle.dispose(), picked.dispose()]);
        },
      };
    } catch (error) {
      await picked.dispose();
      throw error;
    }
  } finally {
    await boxes.dispose();
  }
}

interface WaitState {
  readonly page: WebContents;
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
      state.stillAtWork();
      await asAgent(state.page, () => element.press("ArrowDown", { timeout: state.timeout }));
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
  readonly page: WebContents;
  readonly closeList: boolean;
  readonly filled: boolean;
  readonly previous: string;
  readonly timeout: number;
  readonly stillAtWork: () => void;
}

async function cleanupCombobox(element: ElementHandle, state: CleanupState): Promise<boolean> {
  // Restore before Escape because filtering may reopen the list.
  let restored = !state.filled;
  if (state.filled) {
    state.stillAtWork();
    try {
      if ((await isConnected(element)) && (await element.isEditable())) {
        state.stillAtWork();
        await element.fill(state.previous, { timeout: state.timeout });
      }
    } catch {
      state.stillAtWork();
    }
  }
  if (state.closeList || state.filled) {
    state.stillAtWork();
    try {
      if (await isFocused(element)) {
        state.stillAtWork();
        await asAgent(state.page, () => element.press("Escape", { timeout: state.timeout }));
      }
    } catch {
      state.stillAtWork();
      return false;
    }
  }
  if (state.filled) {
    state.stillAtWork();
    restored = (await isConnected(element)) && (await element.inputValue()) === state.previous;
  }
  return restored;
}

interface FinishState extends Omit<CleanupState, "closeList"> {
  readonly before: JSHandle<unknown[]>;
  readonly picked?: JSHandle<ReturnType<typeof pickOptionElement>>;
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
    const restored = await cleanupCombobox(element, {
      ...state,
      closeList: probe.status !== "no_listbox",
    });
    if (!restored) return { refused: "field_changed" };
    if (sensitive) return { refused: "sensitive_field" };
    return probe.status === "no_match" ? { refused: "no_such_option" } : { refused: "drawn_list" };
  }
  state.stillAtWork();
  try {
    await probe.element.hover({ trial: true, timeout: state.timeout });
    return await clickOption(element, control, probe.element, { ...state, ...probe });
  } catch (error) {
    await cleanupCombobox(element, { ...state, closeList: true });
    throw error;
  }
}

async function clickOption(
  element: ElementHandle,
  control: Control,
  target: ElementHandle,
  state: FinishState,
): Promise<ComboboxOutcome> {
  state.stillAtWork();
  const safeTree =
    (await target.evaluate(isSafeOptionAncestors)) &&
    (await target.evaluate(isSafeOptionDescendants));
  if (!safeTree) {
    if (!(await cleanupCombobox(element, { ...state, closeList: true })))
      return { refused: "field_changed" };
    return { refused: "drawn_list" };
  }
  const optionTexts = await target.evaluate(readOptionOwnWords);
  const ancestorLabels = await target.evaluate(readAncestorLabels, true);
  const ancestorRefs = await target.evaluate(readAncestorLabelledBy, false);
  const ancestorWritten = await readAncestorWritten(target);
  const written = await writtenOf(target, "option");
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
    if (!(await cleanupCombobox(element, { ...state, closeList: true })))
      return { refused: "field_changed" };
    return { refused: "sensitive_field" };
  }
  state.stillAtWork();
  const boxes = await resolveCandidateBoxes(element, state.before);
  try {
    state.stillAtWork();
    if (state.picked && (await target.evaluate(dispatchClick, { picked: state.picked, boxes })))
      return { acted: true };
  } finally {
    await boxes.dispose();
  }
  const restored = await cleanupCombobox(element, { ...state, closeList: true });
  return { refused: restored ? "drawn_list" : "field_changed" };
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
    readonly page: WebContents;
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
