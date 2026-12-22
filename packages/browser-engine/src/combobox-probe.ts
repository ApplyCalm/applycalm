// Finds the option a custom ARIA combobox shows, waits for a list that is still loading, and reads
// what an open list offers (combobox.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import {
  collectVisibleListboxes,
  findLinkedListboxes,
  isFocused,
  pickOptionElement,
  readLinkedIds,
  readOptionLabels,
} from "./combobox-page.ts";
import { isUnsafeOptionText } from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";

const DEBOUNCE_WAIT_MS = 500;
const POLL_SLICE_MS = 40;

/** What an open list offers: its first options' words, and whether it holds more. */
export interface Offered {
  readonly options: readonly string[];
  readonly more: boolean;
}
export const NOTHING_OFFERED: Offered = { options: [], more: false };

export interface ProbeResult {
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

export async function resolveCandidateBoxes(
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

export async function probeOption(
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

export interface WaitState {
  readonly page: WebContents;
  readonly ended: AbortSignal;
  readonly stillAtWork: () => void;
  readonly loadMs?: number;
}

/**
 * Waits for the option to show: a moment for the page to filter a list that shows others, and up
 * to `loadMs` for one that shows none yet, as while its site answers.
 */
export async function waitAndReprobe(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  option: string,
  state: WaitState,
): Promise<ProbeResult> {
  const started = Date.now();
  const loadMs = state.loadMs ?? DEBOUNCE_WAIT_MS;
  let probe = await probeOption(element, before, option);
  try {
    while (
      probe.element === null &&
      ["no_listbox", "no_options", "no_match"].includes(String(probe.status))
    ) {
      const limit = probe.status === "no_match" ? DEBOUNCE_WAIT_MS : loadMs;
      const remaining = started + limit - Date.now();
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

/**
 * The words of the options `element`'s open list shows, so a refusal can name them. One that reads
 * as a field only the person fills, or holds an odd character, is left out, as it is never chosen.
 */
export async function offeredIn(
  element: ElementHandle,
  before: JSHandle<unknown[]>,
  control: Control,
): Promise<Offered> {
  const boxes = await resolveCandidateBoxes(element, before);
  try {
    const { labels, more } = await boxes.evaluate(readOptionLabels);
    const groups = [control.name, ...(control.groups ?? [])];
    return { options: labels.filter((label) => !isUnsafeOptionText(groups, [label])), more };
  } finally {
    await boxes.dispose();
  }
}
