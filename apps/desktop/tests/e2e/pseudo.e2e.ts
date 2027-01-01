// Every preview page with its words made longer (ARCHITECTURE §12.6): none is cut off, sits over
// another or pushes the page sideways. It takes no picture, so the approved ones stay as they are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { describe, test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";
import { overlapFaults } from "./measure.ts";
import { SCREENS } from "./measured-screens.ts";
import { clipped, cutAtStart, textRuns } from "./page-facts.ts";
import { KNOWN, knownBreak } from "./pseudo-known.ts";
import { cutBelow, longWords, MARK, spillsOut, swapWords } from "./pseudo-words.ts";

const neverInFront = watchFront();
const words = longWords(
  JSON.parse(readFileSync(new URL("../../locales/en/app.json", import.meta.url), "utf8")),
);
const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;

/** The pages in four parts, each a test of its own, as a pass over all of them outgrew one. */
const QUARTER = Math.ceil(SCREENS.length / 4);
const PARTS = [1, 2, 3, 4].map((part) => ({
  part,
  screens: SCREENS.slice((part - 1) * QUARTER, part * QUARTER),
}));

/** The breaks of KNOWN the pages had, at both sizes. */
const broken = new Set<RegExp>();

/** What the long words break on the page that shows. */
async function faultsOf(page: Page): Promise<string[]> {
  await swapWords(page, words);
  const runs = await page.evaluate(textRuns);
  const drawn = runs.some(({ text }) => text.includes(MARK)) ? [] : ["No long words show"];
  return [
    ...drawn,
    ...(await page.evaluate(clipped)).map((name) => `Cut off: ${name}`),
    ...(await page.evaluate(cutAtStart)).map((name) => `Cut at its start: ${name}`),
    ...(await page.evaluate(cutBelow)).map((name) => `Cut below: ${name}`),
    ...(await page.evaluate(spillsOut)).map((name) => `Runs out: ${name}`),
    ...overlapFaults(runs),
  ];
}

/** The faults KNOWN does not list. A listed one marks each break it fits as still there. */
const notListed = (screen: string, faults: readonly string[]): string[] =>
  faults.filter((fault) => {
    const known = knownBreak(screen, fault);
    for (const pattern of known?.breaks ?? []) if (pattern.test(fault)) broken.add(pattern);
    return known === undefined;
  });

/** Opens each of `screens` at `size`, and gives what the long words break there. */
async function faultsAt(size: (typeof SIZES)[number], { part, screens }: (typeof PARTS)[number]) {
  const folder = freshFolder(`pseudo-${size.width}-${part}`);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, size);
    const faults: string[] = [];
    for (const screen of screens) {
      await openScreen(app.page, screen);
      const found = notListed(screen, await faultsOf(app.page));
      faults.push(...found.map((fault) => `${screen}: ${fault}`));
    }
    return faults;
  } finally {
    await app.close();
  }
}

// Two apps at once at most, as the measured pass has on a computer with fewer than six cores.
void describe("longer words", { concurrency: availableParallelism() >= 6 ? 2 : 1 }, () => {
  for (const size of SIZES)
    for (const pages of PARTS) {
      const name = `at ${size.width} px, every page holds words that are longer, part ${pages.part} of ${PARTS.length}`;
      void test(name, LIMIT, async () => {
        assert.deepEqual(await faultsAt(size, pages), []);
      });
    }
});

void test("each known break still breaks, so one that is mended leaves the list", () => {
  const mended = KNOWN.flatMap(({ place, breaks }) =>
    breaks.filter((pattern) => !broken.has(pattern)).map(({ source }) => `${place}: ${source}`),
  );
  assert.deepEqual(mended, []);
});

void test(
  "a box that fits the English words and not the longer ones is reported",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("pseudo-planted"), {
      language: "en",
      appearance: "light",
    });
    const { page } = app;
    try {
      await setPageSize(page, SIZES[0]);
      await openScreen(page, "settings/general");
      // The box takes the width of the heading's English words, as a design made in English does.
      await page.evaluate(() => {
        // The other sections stay in the page, hidden.
        const heading = [...document.querySelectorAll<HTMLElement>("[data-section] h2")].find(
          (one) => one.checkVisibility(),
        );
        if (heading === undefined) throw new Error("The page has no heading");
        const range = document.createRange();
        range.selectNodeContents(heading);
        heading.style.width = `${Math.ceil(range.getBoundingClientRect().width) + 1}px`;
        heading.style.overflow = "hidden";
        heading.style.whiteSpace = "nowrap";
        // A shared button in a block, whose longer words wrap out of its one height.
        const button = document.createElement("button");
        button.style.cssText = "display: inline-flex; height: 36px; width: 120px;";
        button.textContent = "Planted";
        heading.after(button);
      });
      assert.deepEqual(await page.evaluate(clipped), []);
      assert.deepEqual(await page.evaluate(cutBelow), []);
      await page.evaluate(() => {
        const button = [...document.querySelectorAll("button")].find(
          (one) => one.textContent === "Planted",
        );
        if (button !== undefined)
          button.textContent = "Planted and a few more words to make it long";
      });
      const faults = await faultsOf(page);
      for (const start of ["Cut off: h", 'Cut below: button "Planted'])
        assert.ok(
          faults.some((fault) => fault.startsWith(start)),
          faults.join("\n"),
        );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
