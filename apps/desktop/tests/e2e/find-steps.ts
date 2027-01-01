// What the end-to-end tests of find share: the bar's field, what the page shows of find, and the
// waits on its count.
import type { Page } from "playwright-core";
import { shown, shownWhen } from "./app.ts";
import type { Say } from "./messages.ts";

export const fieldOf = (page: Page, say: Say) =>
  page.getByRole("searchbox", { name: say("find.label") });
export const boxOf = (page: Page, say: Say) =>
  page.getByRole("textbox", { name: say("composer.label") });

/** Opens the find bar with the shortcut, as a person does. */
export async function openFind(page: Page, say: Say): Promise<void> {
  await page.keyboard.press("ControlOrMeta+f");
  await shown(fieldOf(page, say));
}

/** What the page shows of find: its count, its marks and where the feed stands. */
export const findFacts = (page: Page) =>
  page.evaluate(() => {
    const feed = document.querySelector("[data-part=feed]");
    const count = document.querySelector("[data-part=find-count]");
    if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
    // A mark keeps where its words were when it was made. A range made now reads them.
    const marks = [...(CSS.highlights.get("applycalm-find-in-hand") ?? [])];
    const inHand = marks.map((mark) => {
      const range = new Range();
      range.setStart(mark.startContainer, mark.startOffset);
      range.setEnd(mark.endContainer, mark.endOffset);
      return range;
    });
    const view = feed.getBoundingClientRect();
    const bar = document.querySelector("[data-part=find]")?.getBoundingClientRect();
    return {
      count: count?.textContent ?? null,
      none: count?.classList.contains("text-danger") ?? false,
      others: CSS.highlights.get("applycalm-find")?.size ?? 0,
      // A mark that follows the page costs each change of the page. A still one costs it nothing.
      still: marks.every((mark) => mark instanceof StaticRange),
      // The feed says it holds marks, which is what their styles wait for.
      marked: feed.hasAttribute("data-find-marks"),
      inHand: inHand.map((range) => range.toString()),
      // The element the match in hand starts in, by its id.
      inHandIn: inHand.map((range) => range.startContainer.parentElement?.id ?? ""),
      // The match in hand lies in the feed's view, under the find bar and clear of the feed's end.
      inView:
        inHand.length > 0 &&
        inHand.every((range) => {
          const rect = range.getBoundingClientRect();
          return rect.top >= Math.max(view.top, bar?.bottom ?? 0) && rect.bottom <= view.bottom;
        }),
      top: feed.scrollTop,
      focus: document.activeElement?.id ?? "",
    };
  });

/** Waits until the count reads `at` of `of`. Without `at`, any match may be the one in hand. */
export const counted = (page: Page, of: number | "some", at?: number) =>
  shownWhen(
    page,
    ({ wantOf, wantAt, ANY }) => {
      const text = document.querySelector("[data-part=find-count]")?.textContent ?? "";
      const [nowAt, nowOf] = text.split("/").map(Number);
      if (nowAt === undefined || nowOf === undefined || Number.isNaN(nowOf)) return false;
      if (wantOf === "some" ? nowOf < 2 : nowOf !== wantOf) return false;
      return wantAt === ANY || nowAt === wantAt;
    },
    { wantOf: of, wantAt: at ?? -1, ANY: -1 },
  );

/** Waits until the bar's live region, which a screen reader hears, says `words`. */
export const heard = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ want }) => document.querySelector("[data-part=find] [aria-live]")?.textContent === want,
    { want: words },
  );

/** Waits until the find bar has gone. */
export const closed = (page: Page) =>
  shownWhen(page, () => document.querySelector("[data-part=find]") === null);

export const countOf = async (page: Page): Promise<{ at: number; of: number }> => {
  const [at = 0, of = 0] = ((await findFacts(page)).count ?? "").split("/").map(Number);
  return { at, of };
};

/**
 * Whether a phrase written against the page's direction keeps clear of the count and the buttons:
 * the field keeps the page's direction and the room at its end.
 */
export const roomOf = (page: Page, say: Say) =>
  fieldOf(page, say).evaluate((field) => {
    const style = getComputedStyle(field);
    const box = field.getBoundingClientRect();
    const beside = field.nextElementSibling?.getBoundingClientRect();
    // From the field's end edge to where the count and the buttons start, their offset with it.
    const taken =
      beside === undefined
        ? Infinity
        : style.direction === "rtl"
          ? beside.right - box.left
          : box.right - beside.left;
    const room = Number.parseFloat(style.paddingInlineEnd) + Number.parseFloat(style.borderWidth);
    return {
      asPage: style.direction === getComputedStyle(document.documentElement).direction,
      words: style.unicodeBidi,
      clear: room >= taken,
    };
  });

/**
 * Adds a made-up entry to the feed's list, as a turn adds one. The markup is the test's own.
 */
export async function addToFeed(
  page: Page,
  markup: string,
  where: "end" | "start" = "end",
): Promise<void> {
  await page.locator("[data-part=feed] > ol").evaluate(
    (list, { html, place }) => {
      const entry = document.createElement("li");
      entry.setAttribute("data-find-text", "");
      entry.innerHTML = html;
      if (place === "end") list.append(entry);
      else list.prepend(entry);
    },
    { html: markup, place: where },
  );
}

/** Waits until the page has drawn a frame, so a scroll or a resize has been heard. */
export const drawn = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
