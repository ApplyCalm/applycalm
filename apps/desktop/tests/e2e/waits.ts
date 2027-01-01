// Waits for something the app's own page tells, each with an end. Playwright gives `evaluate` no
// limit, so a promise the page never settles held its test, and then its whole file.
import type { Page } from "playwright-core";
import { STEP_MS } from "./app.ts";

/**
 * The usual longest gap of a double click, for which the live page stays away (DESIGN.md). It is a
 * number of the tests' own, so a shorter hold in the app fails them.
 */
export const DOUBLE_CLICK_MS = 500;

/** What shows that the live page is back in its place: a part that is there again, or one gone. */
export interface Back {
  readonly part: string;
  readonly there: boolean;
}

/** The place of the live page, which the app gives back to it. */
export const PAGE_THERE: Back = { part: "[data-part=browser] [data-part=page]", there: true };
/** The still picture that held the page's place, which the app then drops. */
export const STILL_GONE: Back = { part: "[data-part=browser] [data-part=still]", there: false };

type Took = { readonly ms: number } | { readonly late: string };

/**
 * In the page: how long after the next press of the pointer the live page came back, by the page's
 * own clock, or what the page saw when it did not within `limit` ms. It comes in an object, which
 * the page answers with as soon as it listens for the press.
 */
const watchBack = ({ part, there, limit }: Back & { readonly limit: number }) => {
  const found = () => document.querySelector(part) !== null;
  const took = new Promise<Took>((resolve) => {
    let press: { readonly at: number; readonly on: string } | undefined;
    const look = (): void => {
      if (press !== undefined && found() === there) end({ ms: performance.now() - press.at });
    };
    const note = (event: PointerEvent): void => {
      const on = event.target instanceof Element ? event.target : document.body;
      press = { at: event.timeStamp, on: `${on.tagName} "${on.textContent.slice(0, 40)}"` };
      look();
    };
    const watch = new MutationObserver(look);
    const late = window.setTimeout(() => {
      const heard = press === undefined ? "heard no press" : `heard a press on ${press.on}`;
      const open = document.querySelectorAll("[role=dialog], [data-part=picker]").length;
      const seen = `${part} was ${found() ? "" : "not "}on it, and it had ${open} open windows`;
      end({
        late: `The live page was not back within ${limit} ms. The app's page ${heard}, ${seen}.`,
      });
    }, limit);
    const end = (how: Took): void => {
      window.clearTimeout(late);
      watch.disconnect();
      removeEventListener("pointerdown", note, { capture: true });
      resolve(how);
    };
    addEventListener("pointerdown", note, { capture: true, once: true });
    watch.observe(document.body, { attributes: true, childList: true, subtree: true });
  });
  return { took };
};

/**
 * How long the live page stayed away after `press`, in milliseconds. The page listens before the
 * press is made: Playwright's `mouse.click` waits for nothing, and on a slow Mac its press came
 * before a listener that was asked for in the same moment.
 */
export async function awayAfter(
  page: Page,
  press: () => Promise<void>,
  back: Back,
  limit: number = STEP_MS,
): Promise<number> {
  const watch = await page.evaluateHandle(watchBack, { ...back, limit });
  try {
    await press();
    const took = await watch.evaluate((seen) => seen.took);
    if ("late" in took) throw new Error(took.late);
    return took.ms;
  } finally {
    await watch.dispose();
  }
}

/** What `waiting` gives, or a failure that says `missing` when it gives nothing in STEP_MS. */
export async function within<T>(waiting: Promise<T>, missing: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${missing} within ${STEP_MS} ms`)), STEP_MS);
  });
  try {
    return await Promise.race([waiting, late]);
  } finally {
    clearTimeout(timer);
  }
}
