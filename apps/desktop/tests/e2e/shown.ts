// Every state an end-to-end test waits for is also looked at as a designer would (AGENTS rule 30),
// so a missing border or a block off its line fails the test as a broken button does.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Locator, Page } from "playwright-core";
import { drawnFrom, LOOKED_AT, seen } from "./design-facts.ts";
import { designFaults } from "./design.ts";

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
  // Laying the page out starts the loads of the fonts its text needs, which `ready` then awaits.
  document.body.getBoundingClientRect();
  await document.fonts.ready;
  // A paused animation never finishes, and the picture tests pause every one.
  const ending = document
    .getAnimations()
    .filter(
      (animation) =>
        animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity,
    )
    .map((animation) => {
      const end = animation.effect?.getComputedTiming().endTime;
      const now = animation.currentTime;
      const name =
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? animation.transitionProperty
            : animation.id || "an animation";
      const left =
        typeof end === "number" && typeof now === "number"
          ? (end - now) / Math.abs(animation.playbackRate)
          : 0;
      return { animation, name, left };
    });
  if (ending.some((one) => one.left > bound)) return ending.map((one) => one.name);
  // A cancelled animation has stopped as well, which is all the wait is for.
  let timer = 0;
  await Promise.race([
    Promise.allSettled(ending.map((one) => one.animation.finished)),
    new Promise((resolve) => (timer = window.setTimeout(resolve, bound))),
  ]);
  window.clearTimeout(timer);
  return ending
    .filter((one) => !/^(finished|idle)$/.test(one.animation.playState))
    .map((one) => one.name);
}

/** Fails with each design flaw the app's own page shows now. A site's page is not the app's to judge. */
async function review(page: Page, limit = WAIT_MS): Promise<void> {
  if (![...appAddresses].some((address) => page.url().startsWith(address))) return;
  const late = await page.evaluate(atRest, limit);
  assert.deepEqual(late, [], `${page.url()}: ${late.join(", ")} runs past the wait's ${limit} ms`);
  const drawn = drawnFrom(await page.evaluate(seen, LOOKED_AT));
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
  await locator.waitFor(options);
  await review(locator.page(), options?.timeout);
}

/** Waits for the page's address as Playwright's `waitForURL` does, then reviews the page. */
export async function shownAt(
  page: Page,
  address: Parameters<Page["waitForURL"]>[0],
  options?: Parameters<Page["waitForURL"]>[1],
): Promise<void> {
  await page.waitForURL(address, options);
  await review(page, options?.timeout);
}

type Values = Readonly<Record<string, string | number>>;

/** Waits until `test` of `values` holds in the page, as `waitForFunction` does, then reviews it. */
export async function shownWhen(
  page: Page,
  test: (values: Values) => unknown,
  values: Values = {},
  options?: { readonly timeout?: number },
): Promise<void> {
  await page.waitForFunction(test, values, options);
  await review(page, options?.timeout);
}
