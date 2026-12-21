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
  parentOfOption,
  pickOptionElement,
  readLinkedIds,
} from "./combobox-page.ts";
import {
  isSafeOptionAncestors,
  isSafeOptionDescendants,
  readAncestorLabelledBy,
  readAncestorLabels,
  readOptionOwnWords,
} from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";
import { holdsOdd } from "./guard/odd.ts";
import { isSensitive } from "./guard/sensitive.ts";
import { writtenOf } from "./written.ts";

export { type FocusNode, isFocused };

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);
const DEBOUNCE_WAIT_MS = 500;
const POLL_SLICE_MS = 40;

/** Whether a combobox element is a text-like `<input>` that can safely accept `fill()`. */
export function isTextFillableInput(tag: string, type?: string): boolean {
  return tag.toLowerCase() === "input" && TEXT_INPUT_TYPES.has((type ?? "").toLowerCase());
}

/**
 * Whether any option word source, `writtenOf` text, or enclosing listbox, fieldset, landmark, or
 * control group (including group-to-group pairs like `"Number"` + `"Passport"`) is sensitive or
 * holds odd characters. Passes `role: "option"` on option and written strings so standalone
 * `"Bank"` or `"بنك"` industry options stay allowed.
 */
export function isUnsafeOptionText(
  groups: readonly string[],
  optionTexts: readonly string[],
  written: readonly string[] = [],
): boolean {
  const nonEmptyGroups = groups.filter(Boolean);
  const nonEmptyParts = optionTexts.filter(Boolean);
  const nonEmptyWritten = written.filter(Boolean);
  if (
    nonEmptyGroups.some(holdsOdd) ||
    nonEmptyParts.some(holdsOdd) ||
    nonEmptyWritten.some(holdsOdd)
  )
    return true;
  if (
    nonEmptyGroups.some((group, index) =>
      isSensitive({
        name: group,
        groups: nonEmptyGroups.filter((_, other) => other !== index),
      }),
    )
  )
    return true;
  const joined = nonEmptyParts.join(" ");
  const candidates = nonEmptyParts.length > 1 ? [...nonEmptyParts, joined] : nonEmptyParts;
  return [...candidates, ...nonEmptyWritten].some((part) =>
    isSensitive({ name: part, role: "option", groups: nonEmptyGroups }),
  );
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

async function readTargetWords(
  targets: JSHandle<unknown>,
  index: number,
): Promise<readonly string[] | null> {
  const item = await targets.evaluateHandle(
    (list, idx) => (Array.isArray(list) ? list[idx] : null),
    index,
  );
  try {
    const el = item.asElement();
    if (el === null) return null;
    const labels = await el.evaluate(readAncestorLabels, false);
    const refs = await el.evaluate(readAncestorLabelledBy, true);
    const written = await writtenOf(el, "group");
    return labels === null || refs === null || written === "unread"
      ? null
      : [...labels, ...refs, ...written];
  } finally {
    await item.dispose();
  }
}

async function linkedTargetIsSensitive(element: ElementHandle, control: Control): Promise<boolean> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length === 0) return false;
  const targets = await element.evaluateHandle(findLinkedTargets, ids);
  try {
    const count = await targets.evaluate((list) => (Array.isArray(list) ? list.length : -1));
    if (count < 0) return true;
    const words: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = await readTargetWords(targets, i);
      if (part === null) return true;
      words.push(...part);
    }
    return isUnsafeOptionText([...words, control.name, ...(control.groups ?? [])], []);
  } finally {
    await targets.dispose();
  }
}

interface RevealState extends WaitState {
  readonly fillable: boolean;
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

async function readAncestorWritten(optionEl: ElementHandle): Promise<readonly string[] | "unread"> {
  const parent = await optionEl.evaluateHandle(parentOfOption);
  try {
    const el = parent.asElement();
    return el === null ? "unread" : await writtenOf(el, "group");
  } finally {
    await parent.dispose();
  }
}

async function finishChoice(
  element: ElementHandle,
  control: Control,
  probe: ProbeResult,
  state: Omit<CleanupState, "closeList">,
): Promise<ComboboxOutcome> {
  if (probe.element === null) {
    await cleanupCombobox(element, { ...state, closeList: probe.status !== "no_listbox" });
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
  await probe.element.click({ timeout: state.timeout });
  return { acted: true };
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
  if (await linkedTargetIsSensitive(element, control)) return { refused: "sensitive_field" };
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
      fillable,
    });
    try {
      return await finishChoice(element, control, probe, { ...options, filled, previous });
    } finally {
      await probe.dispose();
    }
  } finally {
    await before.dispose();
  }
}
