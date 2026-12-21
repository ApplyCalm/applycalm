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
} from "./combobox-page.ts";
import {
  isSafeOptionAncestors,
  isSafeOptionDescendants,
  readAncestorLabelledBy,
  readAncestorLabels,
  readLinkedTargetWords,
  readOptionOwnWords,
} from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";
import { holdsOdd } from "./guard/odd.ts";
import { isSensitive } from "./guard/sensitive.ts";

export { type FocusNode, isFocused };

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);
const DEBOUNCE_WAIT_MS = 500;
const POLL_SLICE_MS = 40;

/** Whether a combobox element is a text-like `<input>` that can safely accept `fill()`. */
export function isTextFillableInput(tag: string, type?: string): boolean {
  return tag.toLowerCase() === "input" && TEXT_INPUT_TYPES.has((type ?? "").toLowerCase());
}

/**
 * Whether any option word source or any enclosing listbox, fieldset, landmark, or control group
 * is sensitive or holds odd characters. Checks each option source separately and passes
 * `role: "option"` so standalone "Bank" or "بنك" answers under benign fields stay allowed.
 */
export function isUnsafeOptionText(
  groups: readonly string[],
  optionTexts: readonly string[],
): boolean {
  const nonEmptyGroups = groups.filter(Boolean);
  const nonEmptyParts = optionTexts.filter(Boolean);
  if (nonEmptyGroups.some(holdsOdd) || nonEmptyParts.some(holdsOdd)) return true;
  if (nonEmptyGroups.some((group) => isSensitive({ name: group }))) return true;
  const joined = nonEmptyParts.join(" ");
  const candidates = nonEmptyParts.length > 1 ? [...nonEmptyParts, joined] : nonEmptyParts;
  return candidates.some((part) =>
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
  while (probe.element === null && (probe.status === "no_listbox" || probe.status === "no_match")) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    state.stillAtWork();
    await waitNodeSlice(Math.min(remaining, POLL_SLICE_MS), state.ended);
    state.stillAtWork();
    await probe.dispose();
    probe = await probeOption(element, before, option);
  }
  return probe;
}

async function linkedTargetIsSensitive(element: ElementHandle, control: Control): Promise<boolean> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length === 0) return false;
  const targetWords = await element.evaluate(readLinkedTargetWords, ids);
  if (targetWords === null) return true;
  if (targetWords.length === 0) return false;
  return isUnsafeOptionText([...targetWords, control.name, ...(control.groups ?? [])], []);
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
  if (probe.element !== null) return { probe, filled: false };
  if (probe.status === "no_listbox") {
    await probe.dispose();
    state.stillAtWork();
    await element.press("ArrowDown", { timeout: state.timeout });
    probe = state.fillable
      ? await probeOption(element, before, option)
      : await waitAndReprobe(element, before, option, state);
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
    probe = await waitAndReprobe(element, before, option, state);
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
  const optionTexts = await probe.element.evaluate(readOptionOwnWords);
  const ancestorLabels = await probe.element.evaluate(readAncestorLabels);
  const ancestorRefs = await probe.element.evaluate(readAncestorLabelledBy);
  const allGroups =
    ancestorLabels === null || ancestorRefs === null
      ? undefined
      : [...ancestorLabels, ...ancestorRefs, control.name, ...(control.groups ?? [])];
  if (
    optionTexts === null ||
    allGroups === undefined ||
    isUnsafeOptionText(allGroups, optionTexts)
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
