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
    const inHand = [...(CSS.highlights.get("applycalm-find-in-hand") ?? [])];
    const view = feed.getBoundingClientRect();
    return {
      count: count?.textContent ?? null,
      none: count?.classList.contains("text-danger") ?? false,
      others: CSS.highlights.get("applycalm-find")?.size ?? 0,
      inHand: inHand.map((range) => (range instanceof Range ? range.toString() : "")),
      // The match in hand lies in the feed's view, clear of its edges.
      inView: inHand.every((range) => {
        if (!(range instanceof Range)) return false;
        const rect = range.getBoundingClientRect();
        return rect.top >= view.top && rect.bottom <= view.bottom;
      }),
      top: feed.scrollTop,
      focus: document.activeElement?.id ?? "",
    };
  });

/** Waits until the count reads `at` of `of`, and `of` alone when `at` is not given. */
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
    const beside = field.nextElementSibling?.getBoundingClientRect().width ?? Infinity;
    return {
      asPage: style.direction === getComputedStyle(document.documentElement).direction,
      words: style.unicodeBidi,
      clear: Number.parseFloat(style.paddingInlineEnd) >= beside,
    };
  });
