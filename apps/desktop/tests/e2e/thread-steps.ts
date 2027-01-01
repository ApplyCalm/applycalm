// What the tests of the thread's smaller parts read from the page and do on it. Each but
// `untilStill` runs in the page alone, so it takes what it needs as its one argument and calls
// nothing of this file.
import type { Page } from "playwright-core";
import { shown } from "./app.ts";
import { until } from "./until.ts";

/** Scrolls the feed `back` px from its end, as a person does. */
export async function readBack(back: number): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  const to = feed.scrollHeight - feed.clientHeight - back;
  // A feed that cannot move sends no scroll event, and the wait below would never end.
  if (to < 0 || to === feed.scrollTop) throw new Error(`The feed has no ${back} px to read back`);
  await new Promise((resolve) => {
    feed.addEventListener("scroll", resolve, { once: true });
    feed.scrollTop = to;
  });
}

/** Whether the feed stands on the whole px at or before its true end, where following puts it. */
export function atEnd(): boolean {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return Math.max(0, Math.floor(end)) === feed.scrollTop;
}

/**
 * Presses "Scroll to end", grows the newest entry by 200 px when asked, as a new line from the
 * agent does, and answers how far the feed is from its end one frame later.
 */
export async function pressToEnd(asked: {
  readonly toEnd: string;
  readonly grow: boolean;
}): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  const button = [...document.querySelectorAll("button")].find(
    (found) => found.textContent === asked.toEnd,
  );
  const newest = list.lastElementChild;
  if (button === undefined || !(newest instanceof HTMLElement))
    throw new Error("The page has no Scroll to end, or its feed no entry");
  button.click();
  if (asked.grow) newest.style.paddingBottom = "200px";
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return Math.max(0, Math.floor(end)) - feed.scrollTop;
}

/** Grows the newest entry by 200 px, as a new line from the agent does, and waits two frames. */
export async function growNewest(): Promise<void> {
  const newest = document.querySelector("[data-part=feed] > ol")?.lastElementChild;
  if (!(newest instanceof HTMLElement)) throw new Error("The feed has no entry");
  newest.style.paddingBottom = "200px";
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/**
 * Presses "Scroll to end", turns the wheel over the feed and at that moment grows the newest
 * entry by 200 px, as a line from the agent can, and answers how far the feed is from its end
 * two frames later. The wheel's event is made here: Chromium ends a real one's scroll at once
 * in a test, and a person's lasts while the wheel turns.
 */
export async function wheelAsItGrows(toEnd: string): Promise<number> {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  const button = [...document.querySelectorAll("button")].find(
    (found) => found.textContent === toEnd,
  );
  const newest = list?.lastElementChild;
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  if (button === undefined || !(newest instanceof HTMLElement))
    throw new Error("The page has no Scroll to end, or its feed no entry");
  button.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  feed.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true }));
  newest.style.paddingBottom = "200px";
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return Math.max(0, Math.floor(end)) - feed.scrollTop;
}

/**
 * Presses "Scroll to end" and turns the wheel over the feed at the first frame that finds it 10
 * to 40 px from its end, where a feed follows. Notes where the feed stood then. The wheel's
 * event is made here, as a real one cannot be timed to that frame.
 */
export async function wheelNearEnd(toEnd: string): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  const button = [...document.querySelectorAll("button")].find(
    (found) => found.textContent === toEnd,
  );
  if (!(feed instanceof HTMLElement) || button === undefined)
    throw new Error("The page has no feed, or no Scroll to end");
  const left = () => feed.scrollHeight - feed.clientHeight - feed.scrollTop;
  button.click();
  while (left() > 40) await new Promise((resolve) => requestAnimationFrame(resolve));
  if (left() < 10) throw new Error(`No frame found the feed 10 to 40 px from its end: ${left()}`);
  feed.dataset["wheelTop"] = String(feed.scrollTop);
  feed.dispatchEvent(new WheelEvent("wheel", { deltaY: -2, bubbles: true }));
}

/**
 * Presses "Scroll to end" and one frame later puts the feed `back` px from its end, as a
 * person does with a key or the bar while the feed is on its way.
 */
export async function scrollOnTheWay(asked: {
  readonly toEnd: string;
  readonly back: number;
}): Promise<void> {
  const feed = document.querySelector("[data-part=feed]");
  const button = [...document.querySelectorAll("button")].find(
    (found) => found.textContent === asked.toEnd,
  );
  if (!(feed instanceof HTMLElement) || button === undefined)
    throw new Error("The page has no feed, or no Scroll to end");
  button.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  feed.scrollTop = feed.scrollHeight - feed.clientHeight - asked.back;
}

/** How far the feed stands from the whole px at or before its true end. */
export function fromEnd(): number {
  const feed = document.querySelector("[data-part=feed]");
  const list = feed?.querySelector(":scope > ol");
  if (!(feed instanceof HTMLElement) || !(list instanceof HTMLElement))
    throw new Error("The page has no feed with a list");
  const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
  return Math.max(0, Math.floor(end)) - feed.scrollTop;
}

/** How far the feed went toward its end since the wheel turned, in px. */
export function sinceWheel(): number {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  return feed.scrollTop - Number(feed.dataset["wheelTop"]);
}

/** Whether the feed is where it was three frames later, which a feed on its way is not. */
export async function standsStill(): Promise<boolean> {
  const feed = document.querySelector("[data-part=feed]");
  if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
  const top = feed.scrollTop;
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  return feed.scrollTop === top;
}

/** Waits until the feed is on its way no more. */
export async function untilStill(page: Page): Promise<void> {
  await until(
    "feed that stands still",
    async () => (await page.evaluate(standsStill)) || undefined,
  );
  await shown(page.locator("[data-part=feed]"));
}

/** The detail of the step that says `words`: how many lines it takes, and whether it is cut. */
export function detailFacts(words: string): { lines: number; cut: boolean } {
  const step = [...document.querySelectorAll("[data-part=step]")].find((row) =>
    row.textContent.includes(words),
  );
  const detail = step?.querySelector("bdi");
  if (!(detail instanceof HTMLElement)) throw new Error(`No step says "${words}" with a detail`);
  const line = Number.parseFloat(getComputedStyle(detail).lineHeight);
  return {
    lines: Math.round(detail.getBoundingClientRect().height / line),
    cut: detail.scrollWidth > detail.clientWidth,
  };
}

/** The words the person has selected on the page. */
export const selected = (): string => getSelection()?.toString() ?? "";

/** What a copy of line `index` for a change of agent takes, with the space between words out. */
export function copiedLine(index: number): string {
  const line = document.querySelectorAll("[data-part=agent-changed]")[index];
  const selection = getSelection();
  if (line === undefined || selection === null) throw new Error(`No line ${index} to select`);
  selection.selectAllChildren(line);
  const words = selection.toString().replaceAll(/\s/gu, "");
  selection.removeAllRanges();
  return words;
}

/**
 * The header's title: its lines, whether it is cut, what its tooltip tells, its own direction,
 * and how far its start edge is from the line under it, by the page's direction.
 */
export function titleFacts(): {
  lines: number;
  cut: boolean;
  told: string;
  words: string;
  direction: string;
  fromLine: number;
} {
  const header = document.querySelector("[data-part=agent] header");
  const title = header?.querySelector("h1");
  const under = header?.querySelector("p");
  if (header === null || header === undefined || title === null || title === undefined)
    throw new Error("The agent pane has no header with a title");
  if (under === null || under === undefined) throw new Error("No line is under the title");
  const style = getComputedStyle(title);
  const box = title.getBoundingClientRect();
  const line = under.getBoundingClientRect();
  const rtl = getComputedStyle(header).direction === "rtl";
  return {
    lines: Math.round(box.height / Number.parseFloat(style.lineHeight)),
    cut: title.scrollWidth > title.clientWidth,
    told: title.title,
    words: title.textContent,
    direction: style.direction,
    fromLine: Math.round(rtl ? line.right - box.right : box.left - line.left),
  };
}

/** Where a row of the feed starts its time and its words, by the page's direction. */
interface RowStarts {
  readonly time: number;
  readonly slot: number;
  readonly words: number;
  /** Its parts drawn under 2 px tall with a fill, as a rule is. */
  readonly rules: number;
}

/**
 * Each line for a change of agent, with how wide its first words are drawn, and the feed's first
 * step, each by where it starts its time and its words.
 */
export function lineFacts(): {
  lines: (RowStarts & { label: number; switchAt: number | null })[];
  step: RowStarts;
} {
  const rtl = getComputedStyle(document.documentElement).direction === "rtl";
  const start = (element: Element | undefined) => {
    const box = element?.getBoundingClientRect();
    if (box === undefined) throw new Error("A feed column is missing");
    return Math.round(rtl ? box.right : box.left);
  };
  const starts = (row: Element): RowStarts => ({
    time: start(row.children[0]),
    slot: start(row.children[1]),
    words: start(row.children[2]),
    rules: [...row.querySelectorAll("*")].filter((part) => {
      const box = part.getBoundingClientRect();
      const fill = getComputedStyle(part).backgroundColor;
      return box.width >= 2 && box.height > 0 && box.height < 2 && fill !== "rgba(0, 0, 0, 0)";
    }).length,
  });
  const step = document.querySelector("[data-part=step] > div");
  if (step === null) throw new Error("The feed has no step");
  const lines = [...document.querySelectorAll("[data-part=agent-changed]")].map((line) => {
    const icon = line.children[1]?.querySelector("svg.lucide-arrow-right-left");
    return {
      ...starts(line),
      switchAt: icon?.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        ? start(icon)
        : null,
      label: Math.round(line.querySelector("p > span")?.getBoundingClientRect().width ?? 0),
    };
  });
  return { lines, step: starts(step) };
}

/**
 * How far each dot of the lines for a change of agent stands from the middle of the first line of
 * the part after it, which may break onto a second line.
 */
export function dotsOffFirstLine(): number[] {
  const dots = document.querySelectorAll(
    "[data-part=agent-changed] [aria-hidden=true].rounded-full",
  );
  return [...dots].map((dot) => {
    // The part is the last of the dot's row, and a range gives each line its own box.
    const part = dot.closest("span.inline-flex")?.lastElementChild;
    const range = document.createRange();
    if (part !== null && part !== undefined) range.selectNodeContents(part);
    const line = part === null || part === undefined ? undefined : range.getClientRects()[0];
    if (line === undefined) throw new Error("A dot has no part after it");
    const box = dot.getBoundingClientRect();
    return Math.round(box.top + box.height / 2 - (line.top + line.height / 2));
  });
}

/** Scrolls the feed alone, and not the frame around it, so `element` is at its top. */
export function toFeedTop(element: Element): void {
  const feed = element.closest("[data-part=feed]");
  if (feed === null) throw new Error("The element is in no feed");
  feed.scrollTop += element.getBoundingClientRect().top - feed.getBoundingClientRect().top;
}

/** The gaps between the wrapped lines of each part of the lines for a change of agent. */
export function wrapGaps(): string[] {
  const parts = document.querySelectorAll("[data-part=agent-changed] *");
  const wrapping = [...parts].filter((part) => getComputedStyle(part).flexWrap === "wrap");
  return [...new Set(wrapping.map((part) => getComputedStyle(part).rowGap))];
}
