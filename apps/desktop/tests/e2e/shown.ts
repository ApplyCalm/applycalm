// Every state an end-to-end test waits for is also looked at as a designer would (AGENTS rule 30),
// so a missing border or a block off its line fails the test as a broken button does.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Locator, Page } from "playwright-core";
import { drawnFrom, LOOKED_AT, pageTools, seen, type Seen } from "./design-facts.ts";
import { designFaults } from "./design.ts";
import { fieldFaults } from "./page-facts.ts";

/** Playwright's own limit for a wait given none. */
const WAIT_MS = 30_000;

/** Where the app's own pages are served: its own scheme, and a dev server added at its start. */
const appAddresses = new Set(["applycalm://app/"]);

// A screen the review passed, known by a hash of what it read, is not judged again.
const passed = new Set<string>();

/** Reviews the pages under `address` as the app's own, as the dev build's page served by Vite. */
export function reviewPagesAt(address: string): void {
  appAddresses.add(address);
}

/**
 * In the page: waits until its fonts are in and every running animation that ends has ended,
 * within `bound` ms, and gives the names of those that would run past it.
 */
async function atRest(bound: number): Promise<string[]> {
  const deadline = performance.now() + bound;
  const left = () => Math.max(0, deadline - performance.now());
  /** Whether `wait` settles before the deadline. */
  const inTime = async (wait: Promise<unknown>) => {
    let timer = 0;
    const late = new Promise<boolean>((resolve) => {
      timer = window.setTimeout(resolve, left(), false);
    });
    const settled = await Promise.race([wait.then(() => true), late]);
    window.clearTimeout(timer);
    return settled;
  };
  // Laying the page out starts the loads of the fonts its text needs, which `ready` then awaits.
  document.body.getBoundingClientRect();
  if (!(await inTime(document.fonts.ready))) return ["fonts"];
  // A paused animation never finishes, and the picture tests pause every one.
  const ending = document
    .getAnimations()
    .filter(
      (animation) =>
        animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity,
    )
    .map((animation) => {
      const name =
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? animation.transitionProperty
            : animation.id || "an animation";
      const end = animation.effect?.getComputedTiming().endTime;
      const now = animation.currentTime;
      const rate = animation.playbackRate;
      // One run backwards ends at its start, and one at no speed never ends.
      let runs = 0;
      if (typeof end === "number" && typeof now === "number")
        runs = rate === 0 ? Infinity : rate > 0 ? (end - now) / rate : now / -rate;
      return { animation, name, runs };
    });
  if (ending.some((one) => one.runs > left())) return ending.map((one) => one.name);
  // A cancelled animation has stopped as well, which is all the wait is for.
  await inTime(Promise.allSettled(ending.map((one) => one.animation.finished)));
  return ending
    .filter((one) => !/^(finished|idle)$/.test(one.animation.playState))
    .map((one) => one.name);
}

/** The limit of a wait given `timeout`. Playwright reads 0 as no limit, which the review cannot keep. */
function limitOf(timeout: number | undefined): number {
  assert.notEqual(timeout, 0, "A wait that reviews the page needs a limit, and 0 is none");
  return timeout ?? WAIT_MS;
}

/** Every part of the page as it is at rest, read with the tools the page keeps while it reads. */
async function readPage(page: Page): Promise<Seen[]> {
  const tools = await page.evaluateHandle(pageTools);
  try {
    return await page.evaluate(seen, { properties: LOOKED_AT, tools });
  } finally {
    await tools.dispose();
  }
}

/**
 * Fails with each design flaw the app's own page shows now, within what is left of the wait's
 * `limit` that began at `start`. A site's page is not the app's to judge.
 */
async function review(page: Page, start: number, limit: number): Promise<void> {
  if (![...appAddresses].some((address) => page.url().startsWith(address))) return;
  const late = await page.evaluate(atRest, Math.max(0, limit - (Date.now() - start)));
  assert.deepEqual(late, [], `${page.url()}: ${late.join(", ")} runs past the wait's ${limit} ms`);
  const fields = await page.evaluate(fieldFaults);
  assert.deepEqual(fields, [], `${page.url()} shows design flaws:\n${fields.join("\n")}`);
  const drawn = drawnFrom(await readPage(page));
  const key = createHash("sha256").update(JSON.stringify(drawn)).digest("hex");
  if (passed.has(key)) return;
  const faults = designFaults(drawn);
  assert.deepEqual(faults, [], `${page.url()} shows design flaws:\n${faults.join("\n")}`);
  passed.add(key);
}

/** Waits for `locator` as Playwright's `waitFor` does, then reviews the page it is on. */
export async function shown(
  locator: Locator,
  options?: Parameters<Locator["waitFor"]>[0],
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await locator.waitFor(options);
  await review(locator.page(), start, limit);
}

/** Waits for the page's address as Playwright's `waitForURL` does, then reviews the page. */
export async function shownAt(
  page: Page,
  address: Parameters<Page["waitForURL"]>[0],
  options?: Parameters<Page["waitForURL"]>[1],
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await page.waitForURL(address, options);
  await review(page, start, limit);
}

type Values = Readonly<Record<string, string | number>>;

/** Waits until `test` of `values` holds in the page, as `waitForFunction` does, then reviews it. */
export async function shownWhen(
  page: Page,
  test: (values: Values) => unknown,
  values: Values = {},
  options?: { readonly timeout?: number },
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await page.waitForFunction(test, values, options);
  await review(page, start, limit);
}

/**
 * Waits until every face the page's text uses has loaded. Leaving the page earlier cancels a
 * load, and the cancelled request reads as a failed one. Laying the page out starts each load.
 */
async function fontsLoaded(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.body.getBoundingClientRect();
    return document.fonts.ready.then(() => undefined);
  });
}

/**
 * Whether the page draws `screen` with no part still drawing. A part such as a CV's sheet says so
 * while it draws, and the page is reviewed and shot once it is done.
 */
export const drawnWhole = ({ screen }: Readonly<Record<string, string | number>>) =>
  document.querySelector('[aria-busy="true"]') === null &&
  [...document.querySelectorAll("[data-screen]")].some(
    (one) =>
      one.getAttribute("data-screen") === screen &&
      one.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  );

let screenOpens = 0;

/** Opens one preview page afresh and waits until it is drawn in its own fonts. */
export async function openScreen(page: Page, screen: string): Promise<void> {
  await fontsLoaded(page);
  screenOpens += 1;
  await page.goto(`applycalm://app/index.html?open=${screenOpens}#preview/${screen}`);
  await shownWhen(page, drawnWhole, { screen });
}
