// What the tests of the thread's smaller parts read from the page and do on it. Each runs in the
// page alone, so it takes what it needs as its one argument and calls nothing of this file.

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

/** Selects the detail of the step that says `words`, as a person does to copy it. */
export function selectDetail(words: string): void {
  const step = [...document.querySelectorAll("[data-part=step]")].find((row) =>
    row.textContent.includes(words),
  );
  const detail = step?.querySelector("bdi");
  if (!(detail instanceof HTMLElement)) throw new Error(`No step says "${words}" with a detail`);
  getSelection()?.selectAllChildren(detail);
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

/**
 * Each line for a change of agent: the width of the hairline before its words and of the one
 * after, and how wide its first words are drawn.
 */
export const lineFacts = (): { before: number; after: number; label: number }[] =>
  [...document.querySelectorAll("[data-part=agent-changed]")].map((line) => ({
    before: Math.round(line.firstElementChild?.getBoundingClientRect().width ?? 0),
    after: Math.round(line.lastElementChild?.getBoundingClientRect().width ?? 0),
    label: Math.round(line.querySelector("p > span")?.getBoundingClientRect().width ?? 0),
  }));
