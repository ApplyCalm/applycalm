// Every state an end-to-end test waits for is also looked at as a designer would (AGENTS rule 30),
// so a missing border or a block off its line fails the test as a broken button does.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Locator, Page } from "playwright-core";
import { drawnFrom, seen } from "./design-facts.ts";
import { designFaults } from "./design.ts";

const APP = "applycalm://app/";

// A screen the review passed, known by a hash of what it read, is not judged again.
const passed = new Set<string>();

/** Waits until the page's fonts are in and every running animation that ends has ended. */
async function atRest(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // A paused animation never finishes, and the picture tests pause every one.
    const ending = document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === "running" &&
          animation.effect?.getTiming().iterations !== Infinity,
      );
    // A cancelled animation has stopped as well, which is all the wait is for.
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });
}

/** Fails with each design flaw the app's own page shows now. A site's page is not the app's to judge. */
async function review(page: Page): Promise<void> {
  if (!page.url().startsWith(APP)) return;
  await atRest(page);
  const drawn = drawnFrom(await page.evaluate(seen));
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
  await review(locator.page());
}
