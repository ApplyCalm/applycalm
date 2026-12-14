// The steps the frame's tests share: its parts, where they are, and the drags a hand makes on them.
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { shownWhen } from "./app.ts";

export const dock = (page: Page) => page.locator("[data-part=sidebar-dock]");
export const edge = (page: Page) => page.locator("[data-part=sidebar-edge]");
export const restore = (page: Page) => page.locator("[data-part=sidebar-restore]");
export const agent = (page: Page) => page.locator("[data-part=agent]");
export const agentEdge = (page: Page) => page.locator("[data-part=agent-edge]");

export async function boxOf(
  locator: Locator,
): Promise<{ x: number; y: number; w: number; h: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("The part is not on the page");
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

export const widthOf = async (locator: Locator): Promise<number> =>
  Math.round((await boxOf(locator)).w);

/** Waits until the part is this wide, then reviews the page as a designer would. */
export const wide = (page: Page, part: string, width: number): Promise<void> =>
  shownWhen(
    page,
    ({ selector, want }) => {
      const found = document.querySelector(String(selector));
      return found !== null && Math.round(found.getBoundingClientRect().width) === want;
    },
    { selector: `[data-part=${part}]`, want: width },
  );

/** The middle of a part, where a person takes hold of it. */
export async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await boxOf(locator);
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** Drags from `from` by `by` across the page, in steps, as a hand does. */
export async function drag(page: Page, from: { x: number; y: number }, by: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by, from.y, { steps: 8 });
  await page.mouse.up();
}

/** Outward, for an end edge: to the right, and to the left in Arabic. */
export const out = (language: Language, by: number): number => (language === "ar" ? -by : by);

export const hidden = (page: Page) =>
  shownWhen(page, () => {
    const part = document.querySelector("[data-part=sidebar-dock]");
    return part !== null && part.getBoundingClientRect().width === 0 && part.hasAttribute("inert");
  });

/** Whether the sidebar is hidden a frame after what was just done, so a change had time to draw. */
export const stillHidden = (page: Page): Promise<boolean> =>
  page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(done));
    return document.querySelector("[data-part=sidebar-dock]")?.hasAttribute("inert") === true;
  });
