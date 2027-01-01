// What the end-to-end tests of the turn rail share: what the page shows of the rail and where
// the feed stands, and the waits on them.
import type { Page } from "playwright-core";
import { freshFolder, openScreen, shown, shownWhen, startApp } from "./app.ts";

/** Runs `steps` on Saffron's Workspace, which has five marks and opens at its end. */
export async function onSaffron(name: string, steps: (page: Page) => Promise<void>): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await openScreen(app.page, "workspace/saffron");
    await shown(app.page.locator("[data-part=rail]"));
    await steps(app.page);
  } finally {
    await app.close();
  }
}

/** What the page shows of the rail: its strips, its preview and where each marked entry lies. */
export const railFacts = (page: Page) =>
  page.evaluate(() => {
    const feed = document.querySelector("[data-part=feed]");
    if (!(feed instanceof HTMLElement)) throw new Error("The page has no feed");
    const rail = document.querySelector("[data-part=rail]");
    const view = feed.getBoundingClientRect();
    const strips = [...(rail?.querySelectorAll("[data-mark]") ?? [])];
    const boxes = strips.map((strip) => strip.getBoundingClientRect());
    const entries = strips.map((strip) => Number(strip.getAttribute("data-mark")));
    const preview = rail?.querySelector("[data-part=rail-preview]");
    return {
      shows: rail !== null,
      // The feed's entry each strip stands for, by its place in the list.
      entries,
      lit: strips.map((strip) => strip.getAttribute("data-lit") === "true"),
      widths: boxes.map((box) => Math.round(box.width)),
      // Where each strip's middle lies, for the pointer.
      at: boxes.map((box) => ({
        x: Math.round(box.x + box.width / 2),
        y: Math.round(box.y + box.height / 2),
      })),
      // How far under the feed's top each marked entry starts.
      under: entries.map((entry) => {
        const box = feed.querySelector(`ol > li:nth-child(${entry + 1})`)?.getBoundingClientRect();
        return box === undefined ? Number.NaN : Math.round(box.top - view.top);
      }),
      preview: preview?.textContent ?? null,
      top: Math.round(feed.scrollTop),
      fromEnd: Math.round(feed.scrollHeight - feed.scrollTop - feed.clientHeight),
    };
  });

/**
 * Waits until the entry of the strip at `strip` starts `under` px under the feed's top and the
 * feed stands still there: a smooth move to another place passes through it for a frame.
 */
export async function arrived(page: Page, strip: number, under: number): Promise<void> {
  // Where an earlier wait left the feed says nothing of this one.
  await page.evaluate(() => Reflect.deleteProperty(window, "railStoodAt"));
  await shownWhen(
    page,
    ({ strip: which, under: far }) => {
      const feed = document.querySelector("[data-part=feed]");
      const mark = document.querySelectorAll("[data-part=rail] [data-mark]")[Number(which)];
      const entry = feed?.querySelector(
        `ol > li:nth-child(${Number(mark?.getAttribute("data-mark")) + 1})`,
      );
      if (feed === null || feed === undefined || entry === null || entry === undefined)
        return false;
      const top = entry.getBoundingClientRect().top - feed.getBoundingClientRect().top;
      const still = Reflect.get(window, "railStoodAt") === feed.scrollTop;
      Reflect.set(window, "railStoodAt", feed.scrollTop);
      return still && Math.round(top) === far;
    },
    { strip, under },
  );
}

/** Waits until the mark at `mark` is the one in hand, or with -1 until none is. */
export const inHand = (page: Page, mark: number) =>
  shownWhen(
    page,
    ({ mark: want }) =>
      (document.querySelector("[data-part=rail-marks]")?.getAttribute("data-current") ?? "-1") ===
      String(want),
    { mark },
  );

/** Waits until the step named `name` shows whole, or with `shows` false does not show at all. */
export const stepShows = (page: Page, name: string, shows: boolean) =>
  shownWhen(
    page,
    ({ name: label, opacity }) => {
      const step = [...document.querySelectorAll("[data-part=rail] button")].find(
        (button) => button.getAttribute("aria-label") === label,
      );
      return step !== undefined && getComputedStyle(step).opacity === opacity;
    },
    { name, opacity: shows ? "1" : "0" },
  );

/** Puts the feed at `top` and waits until the page has heard the scroll and drawn. */
export const scrolledTo = (page: Page, top: number) =>
  page.locator("[data-part=feed]").evaluate(async (feed, to) => {
    if (Math.round(feed.scrollTop) !== to) {
      await new Promise((heard) => {
        feed.addEventListener("scroll", heard, { once: true });
        feed.scrollTop = to;
      });
    }
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, top);
