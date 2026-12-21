// Guarded selection for custom ARIA comboboxes on tested playbooks (React-Select, Greenhouse,
// Ashby, Lever). Opens only via focus, ArrowDown, or text filtering (never clicks an unverified
// container) and clicks only a verified non-submitting, non-sensitive [role="option"] inside a
// linked or single newly opened visible listbox. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { ElementHandle, JSHandle } from "playwright-core";
import {
  collectVisibleListboxes,
  findLinkedListboxes,
  type FocusNode,
  isConnected,
  isFocused,
  pickOptionElement,
  readLinkedIds,
  waitForListboxChange,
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

export { type FocusNode, isFocused };

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);
const DEBOUNCE_WAIT_MS = 500;
const DEBOUNCE_SLICE_MS = 100;

/** Whether a combobox element is a text-like `<input>` that can safely accept `fill()`. */
export function isTextFillableInput(tag: string, type?: string): boolean {
  return tag.toLowerCase() === "input" && TEXT_INPUT_TYPES.has((type ?? "").toLowerCase());
}

/**
 * Whether a dynamically opened option or any of its enclosing listbox, fieldset, or control
 * groups is sensitive or holds odd characters. Passes `role: "option"` so standalone "Bank" or
 * "بنك" answers under benign fields like "Industry" stay allowed.
 */
export function isUnsafeOptionText(groups: readonly string[], optionText: string): boolean {
  const nonEmpty = groups.filter(Boolean);
  if (holdsOdd(optionText) || nonEmpty.some(holdsOdd)) return true;
  if (nonEmpty.some((group) => isSensitive({ name: group }))) return true;
  return isSensitive({ name: optionText, role: "option", groups: nonEmpty });
}

export type ComboboxOutcome =
  | { readonly acted: true }
  | { readonly refused: "drawn_list" | "no_such_option" | "sensitive_field" };

interface ProbeResult {
  readonly element: ElementHandle | null;
  readonly status: unknown;
  readonly dispose: () => Promise<void>;
}

async function resolveCandidateBoxes(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
): Promise<JSHandle<unknown[]>> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0) return element.evaluateHandle(findLinkedListboxes, ids);
  if (!(await isFocused(element))) return before.evaluateHandle(() => []);
  const current = await element.evaluateHandle(collectVisibleListboxes);
  try {
    // Reject ambiguous multiple newly opened listboxes when the combobox has no aria-controls/owns.
    return await current.evaluateHandle((now, prev) => {
      const added = now.filter((el) => !prev.includes(el));
      return added.length === 1 ? added : [];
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

async function waitAndReprobe(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
  stillAtWork: () => void,
): Promise<ProbeResult> {
  const deadline = Date.now() + DEBOUNCE_WAIT_MS;
  let probe = await probeOption(element, before, option);
  while (probe.element === null && (probe.status === "no_listbox" || probe.status === "no_match")) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    stillAtWork();
    const slice = Math.min(remaining, DEBOUNCE_SLICE_MS);
    const changed = await element.evaluate(waitForListboxChange, slice);
    stillAtWork();
    // Re-probe after a quiet slice too in case options rendered between the prior probe and observe().
    if (!changed && Date.now() < deadline) {
      await probe.dispose();
      probe = await probeOption(element, before, option);
      continue;
    }
    await probe.dispose();
    probe = await probeOption(element, before, option);
    if (!changed) break;
  }
  return probe;
}

interface RevealState {
  readonly fillable: boolean;
  readonly timeout: number;
  readonly stillAtWork: () => void;
}

async function revealOption(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
  state: RevealState,
): Promise<{ readonly probe: ProbeResult; readonly filled: boolean }> {
  let probe = await probeOption(element, before, option);
  if (probe.element !== null) return { probe, filled: false };
  if (probe.status === "no_listbox") {
    await probe.dispose();
    state.stillAtWork();
    await element.press("ArrowDown", { timeout: state.timeout });
    probe = await probeOption(element, before, option);
  }
  let filled = false;
  if (
    probe.element === null &&
    state.fillable &&
    (probe.status === "no_listbox" || probe.status === "no_match")
  ) {
    await probe.dispose();
    state.stillAtWork();
    filled = true;
    await element.fill(option.trim(), { timeout: state.timeout });
    probe = await waitAndReprobe(element, before, option, state.stillAtWork);
  }
  return { probe, filled };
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
  // the listbox after Escape closes it.
  if (state.filled && (await isConnected(element)) && (await element.isEditable())) {
    state.stillAtWork();
    await element.fill(state.previous, { timeout: state.timeout });
  }
  if ((state.closeList || state.filled) && (await isFocused(element))) {
    state.stillAtWork();
    await element.press("Escape", { timeout: state.timeout });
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
  const optionText = await probe.element.evaluate(readOptionOwnWords);
  const ancestorLabels = await probe.element.evaluate(readAncestorLabels);
  const ancestorRefs = await probe.element.evaluate(readAncestorLabelledBy);
  const allGroups =
    ancestorLabels === null || ancestorRefs === null
      ? undefined
      : [...ancestorLabels, ...ancestorRefs, control.name, ...(control.groups ?? [])];
  if (optionText === null || allGroups === undefined || isUnsafeOptionText(allGroups, optionText)) {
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
  options: { readonly timeout: number; readonly stillAtWork: () => void },
): Promise<ComboboxOutcome> {
  options.stillAtWork();
  const fillable = isTextFillableInput(control.tag, control.type);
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
