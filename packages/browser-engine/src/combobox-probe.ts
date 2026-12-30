// Finds the option a custom ARIA combobox shows, waits for a list that is still loading, and reads
// what an open list offers (combobox.ts). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, JSHandle } from "playwright-core";
import {
  type Before,
  collectShown,
  findLinkedListboxes,
  findLinkedTargets,
  focusedWith,
  pickOptionElement,
  readLinkedIds,
  readShownOptions,
} from "./combobox-page.ts";
import { optionRefusal } from "./combobox-safety.ts";
import type { Element as Control } from "./guard/act.ts";

// How long a list may take to show the option: its site may answer it.
const LOAD_MS = 4000;
const POLL_SLICE_MS = 40;
const LISTBOX = '[role~="listbox" i]';

/** What an open list offers: its first options' words, and whether it holds more. */
export interface Offered {
  readonly options: readonly string[];
  readonly more: boolean;
}
/** The same with the words of every option, by which ApplyCalm reads a pick back. No answer has them. */
export interface Listed extends Offered {
  readonly every: readonly string[];
}
export const NOTHING_OFFERED: Listed = { options: [], more: false, every: [] };

export interface ProbeResult {
  readonly picked?: JSHandle<ReturnType<typeof pickOptionElement>>;
  readonly element: ElementHandle | null;
  readonly status: unknown;
  readonly dispose: () => Promise<void>;
}

/** Waits on Node's timer (never page timers) and wakes immediately if `ended` aborts. */
export function waitNodeSlice(ms: number, ended: AbortSignal): Promise<void> {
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

/** The visible listboxes in the roots around `element` that did not show before it opened. */
export async function openedBoxes(
  element: ElementHandle,
  before: JSHandle<Before>,
): Promise<JSHandle<unknown[]>> {
  const lists = await before.evaluateHandle((held) => held.lists);
  const now = await element.evaluateHandle(collectShown, { lists, selector: LISTBOX });
  try {
    return await now.evaluateHandle(
      ({ shown }, prev) => shown.filter((el) => !prev.shown.includes(el)),
      before,
    );
  } finally {
    await Promise.all([lists.dispose(), now.dispose()]);
  }
}

export async function resolveCandidateBoxes(
  element: ElementHandle,
  before: JSHandle<Before>,
): Promise<JSHandle<unknown[] | "ambiguous">> {
  const ids = await element.evaluate(readLinkedIds);
  if (ids.length > 0) return element.evaluateHandle(findLinkedListboxes, { ids, before });
  const boxes = await openedBoxes(element, before);
  const held = await element.evaluateHandle(focusedWith, { before, boxes });
  try {
    // A list no attribute names is the field's only while the field, or the list, has the focus.
    if (held.asElement() === null) return await before.evaluateHandle(() => []);
    // Return "ambiguous" when multiple newly opened listboxes appear without aria-controls/owns
    // so revealOption skips further input and finishChoice closes them with Escape.
    return await boxes.evaluateHandle((added) => (added.length > 1 ? "ambiguous" : added));
  } finally {
    await Promise.all([boxes.dispose(), held.dispose()]);
  }
}

/**
 * The element a key that closes the list goes to: `element`, or what holds the focus inside the
 * list it opened, or nothing when the focus is elsewhere.
 */
export async function focusHeld(
  element: ElementHandle,
  before: JSHandle<Before>,
): Promise<ElementHandle | null> {
  const ids = await element.evaluate(readLinkedIds);
  const boxes =
    ids.length > 0
      ? await element.evaluateHandle(findLinkedTargets, { ids, before })
      : await openedBoxes(element, before);
  try {
    const held = await element.evaluateHandle(focusedWith, { before, boxes });
    const focused = held.asElement();
    if (focused === null) await held.dispose();
    return focused;
  } finally {
    await boxes.dispose();
  }
}

export async function probeOption(
  element: ElementHandle,
  before: JSHandle<Before>,
  option: string,
): Promise<ProbeResult> {
  const boxes = await resolveCandidateBoxes(element, before);
  try {
    const picked = await boxes.evaluateHandle(pickOptionElement, { before, option });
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
}

/**
 * Waits for the option to show. A list that shows others is waited for as long as an empty one,
 * since it may keep the options it had until its site answers.
 */
export async function waitAndReprobe(
  element: ElementHandle,
  before: JSHandle<Before>,
  option: string,
  state: WaitState,
): Promise<ProbeResult> {
  const deadline = Date.now() + LOAD_MS;
  let probe = await probeOption(element, before, option);
  try {
    while (
      probe.element === null &&
      ["no_listbox", "no_options", "no_match"].includes(String(probe.status))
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

type Shown = ReturnType<typeof readShownOptions>;

/** The words of each of `first`'s options that is still the same one, or nothing in its place. */
const unchangedIn = (later: Shown, first: Shown) =>
  first.options.map(({ element, words }) =>
    later.options.some((now) => now.element === element && now.words === words) ? words : undefined,
  );

/**
 * The words of the options `element`'s open list shows, so a refusal can name them. One the guard
 * would not click, as a value only the person gives or one switched off, is left out.
 */
export async function offeredIn(
  element: ElementHandle,
  before: JSHandle<Before>,
  { control, stillAtWork }: { readonly control: Control } & Pick<WaitState, "stillAtWork">,
): Promise<Listed> {
  const boxes = await resolveCandidateBoxes(element, before);
  const shown = await boxes.evaluateHandle(readShownOptions, before);
  try {
    const { count, more, every } = await shown.evaluate((read) => ({
      count: read.options.length,
      more: read.more,
      every: read.every,
    }));
    const safe = new Set<number>();
    for (let index = 0; index < count; index += 1) {
      // The person may take the tab during a long list, and their own press waits on no read.
      stillAtWork();
      const option = await shown.evaluateHandle((read, i) => read.options[i]?.element, index);
      const target = option.asElement();
      if (
        target !== null &&
        (await optionRefusal(target, { element, control, before }, boxes)) === undefined
      )
        safe.add(index);
      await option.dispose();
    }
    // The page may have reused an option for other words since they were read.
    const now = await boxes.evaluateHandle(readShownOptions, before);
    const words = await now.evaluate(unchangedIn, shown);
    await now.dispose();
    return {
      options: words.flatMap((said, at) => (safe.has(at) ? (said ?? []) : [])),
      more,
      every,
    };
  } finally {
    await Promise.all([shown.dispose(), boxes.dispose()]);
  }
}

/**
 * The options of a second list that a press opened in place of the first. Of a first list too long
 * to read whole, nobody can tell which options are new, so it answers none.
 */
export async function openedSince(
  element: ElementHandle,
  before: JSHandle<Before>,
  state: Parameters<typeof offeredIn>[2],
  held: readonly Offered[],
): Promise<Offered> {
  if (held.some((one) => one.more)) return NOTHING_OFFERED;
  const { options, more } = await offeredIn(element, before, state);
  return { options: options.filter((one) => !held.some((was) => was.options.includes(one))), more };
}

/** What the words typed found, then what the list held before them, which they may have hidden. */
export const bothOffered = (found: Offered, held: Offered): Offered => {
  const all = [...new Set([...found.options, ...held.options])];
  return { options: all.slice(0, 50), more: found.more || held.more || all.length > 50 };
};
