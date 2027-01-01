// What the measured pass reads from a page counts what a person sees there: planted parts, each
// beside one that differs in the point at hand alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";
import { nameFaults } from "./measure.ts";
import {
  fieldNames,
  hiddenLines,
  icons,
  popupsAndPage,
  structure,
  textRuns,
} from "./page-facts.ts";

const neverInFront = watchFront();

/** Puts `html` over the page in a box of its own, in place of what an earlier call put there. */
function plant(html: string): void {
  document.querySelector("#planted")?.remove();
  const box = document.createElement("div");
  box.id = "planted";
  box.style.cssText =
    "position: fixed; inset: 0; z-index: 50; background: rgb(255, 255, 255); color: rgb(0, 0, 0)";
  box.setHTMLUnsafe(html);
  // The page's policy refuses a style written in markup, and takes one a script sets.
  for (const part of box.querySelectorAll<HTMLElement>("[data-css]"))
    part.style.cssText = part.dataset["css"] ?? "";
  document.body.append(box);
}

/** Runs `body` on a preview page of a started app. */
async function onPage(name: string, body: (page: Page) => Promise<void>): Promise<void> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    await openScreen(app.page, "workspace");
    await body(app.page);
  } finally {
    await app.close();
  }
}

/** A sheet 20 px high that hides what lies `top` px down. */
const over = (top: number) =>
  `<div data-css="position: absolute; inset-inline: 0; top: ${top}px; height: 20px; background: rgb(240, 240, 240)"></div>`;

void test("a line under a menu is hidden, and the next line of its paragraph shows", LIMIT, () =>
  onPage("facts-lines", async (page) => {
    // The words are one text node, which the width breaks in two.
    const words =
      '<p data-css="margin: 0; width: 60px; font-size: 10px; line-height: 20px">Orchard Kestrel</p>';
    const seen = async (html: string) => {
      await page.evaluate(plant, html);
      const runs = await page.evaluate(textRuns);
      return runs
        .filter(({ whole }) => /Orchard/.test(whole))
        .map(({ text, boxes }) => [text, ...boxes.map((box) => box.y < 20)]);
    };
    assert.deepEqual(await seen(words), [["Orchard Kestrel", true, false]]);
    assert.deepEqual(await seen(words + over(0)), [["Kestrel", false]]);
    assert.deepEqual(await seen(words + over(20)), [["Orchard", true]]);
    assert.deepEqual(await seen(words + over(0) + over(20)), []);
    // A word that breaks in two shows while one half does, and so does a line cut to its lower part.
    const long = words
      .replace("60px", "60px; overflow-wrap: anywhere")
      .replace("Orchard Kestrel", "Orchard-to-Kestrel");
    assert.deepEqual(await seen(long + over(0)), [["Orchard-to-Kestrel", false]]);
    const cut = `<div data-css="height: 26px; overflow: hidden">${words}</div>`;
    assert.deepEqual(await seen(cut + over(0)), [["Kestrel", false]]);
  }),
);

void test(
  "only a sheet that is painted hides a line, also one the pointer goes through",
  LIMIT,
  () =>
    onPage("facts-covers", async (page) => {
      // A date in the machine's form, before or after a line in a person's words.
      const lines = ["Visible 2026-10-05", "Next sentence"];
      const dates = async (words: readonly string[], more: string) => {
        const text = `<p data-css="margin: 0; font-size: 14px; line-height: 20px; white-space: pre">${words.join("\n")}</p>`;
        const top = words.indexOf("Visible 2026-10-05") * 20;
        const css = `position: absolute; left: 0; top: ${top}px; width: 225px; height: 20px; ${more}`;
        await page.evaluate(plant, more === "" ? text : `${text}<div data-css="${css}"></div>`);
        const runs = await page.evaluate(textRuns);
        return runs.filter(({ text: seen }) => seen.includes("2026-10-05")).length;
      };
      const white = "background: rgb(255, 255, 255)";
      const unpainted = [
        "",
        "background: none",
        "background: rgba(255, 255, 255, 0)",
        "background: oklab(1 0 0 / 0)",
        `${white}; opacity: 0`,
        `${white}; visibility: hidden`,
      ];
      for (const words of [lines, lines.toReversed()]) {
        for (const more of unpainted)
          assert.equal(await dates(words, more), 1, `${words[0]} ${more}`);
        for (const more of [white, `${white}; pointer-events: none`, "background: rgb(255, 0, 0)"])
          assert.equal(await dates(words, more), 0, `${words[0]} ${more}`);
      }
    }),
);

void test("only what is drawn counts as a heading, a navigation, a dialog or a part", LIMIT, () =>
  onPage("facts-shown", async (page) => {
    const counted = async (style: string) => {
      await page.evaluate(
        plant,
        `<div data-css="${style}"><h4>Kestrel</h4><nav><button>Wrenfield</button></nav>
         <div role="dialog">Orchard Lane</div><p data-part="planted">Harrow</p></div>`,
      );
      const { headings, navigation, dialog, parts } = await page.evaluate(structure);
      return {
        heading: headings.includes(4),
        navigation,
        dialog,
        part: parts.some(({ part }) => part === "planted"),
      };
    };
    const shown = await counted("");
    const none = { heading: false, navigation: shown.navigation - 1, dialog: false, part: false };
    assert.deepEqual(
      { ...shown, navigation: 0 },
      { ...none, navigation: 0, heading: true, dialog: true, part: true },
    );
    for (const style of ["display: none", "visibility: hidden", "opacity: 0"])
      assert.deepEqual(await counted(style), none, style);
  }),
);

void test("the product's name counts only while it is drawn, also in an inert part", LIMIT, () =>
  onPage("facts-name", async (page) => {
    const named = async (part: string, style: string) => {
      await page.evaluate(
        plant,
        `<div data-css="${part}"><span data-css="${style}">Kestrel</span></div>`,
      );
      return nameFaults(await page.evaluate(textRuns), "Kestrel", false).length === 0;
    };
    assert.equal(await named("", ""), true);
    for (const style of ["display: none", "visibility: hidden", "opacity: 0"]) {
      assert.equal(await named("", style), false, style);
      assert.equal(await named(style, ""), false, style);
    }
    await page.evaluate(plant, "<div inert>Kestrel</div>");
    assert.deepEqual(nameFaults(await page.evaluate(textRuns), "Kestrel", false), []);
    assert.equal(
      await page.evaluate(() => document.querySelector("#planted [inert]") !== null),
      true,
    );
  }),
);

void test("a field is named as a screen reader names it, and a hidden one is left out", LIMIT, () =>
  onPage("facts-fields", async (page) => {
    await page.evaluate(
      plant,
      `<form><input type="hidden" name="currency"><input type="hidden" name="per">
       <span id="from">From</span><span id="to">To</span><span id="year">a year</span>
       <input aria-labelledby="from year"><input aria-labelledby="to year" aria-label="Unread">
       <label>Email <input></label><input aria-label="Email"><input data-css="visibility: hidden"></form>`,
    );
    const forms = await page.evaluate(fieldNames);
    assert.deepEqual(forms.at(-1), ["From a year", "To a year", "Email", "Email"]);
  }),
);

void test("an icon is as wide and as high as it is laid out, also while it turns", LIMIT, () =>
  onPage("facts-icons", async (page) => {
    await page.evaluate(
      plant,
      `<svg class="planted" data-css="width: 16px; height: 14px"></svg>
       <svg class="planted" data-css="width: 16px; height: 16px; rotate: 45deg"></svg>`,
    );
    const found = await page.evaluate(icons);
    const sizes = found.filter(({ name }) => name === "planted").map(({ size }) => size);
    assert.deepEqual(sizes, [
      [16, 14],
      [16, 16],
    ]);
  }),
);

void test(
  "a list of choices placed over the page is a popup, and one in its flow is none",
  LIMIT,
  () =>
    onPage("facts-lists", async (page) => {
      const before = (await page.evaluate(popupsAndPage)).popups.length;
      const list = '<div role="listbox"><div role="option">Orchard Lane</div></div>';
      await page.evaluate((html) => {
        document.body.insertAdjacentHTML("beforeend", html);
      }, `<div id="flowing">${list}</div>`);
      assert.equal((await page.evaluate(popupsAndPage)).popups.length, before);
      await page.evaluate(
        plant,
        `<div data-css="position: absolute; left: 20px; top: 30px; width: 200px; height: 90px">${list}</div>`,
      );
      const { popups } = await page.evaluate(popupsAndPage);
      assert.deepEqual(popups.at(-1), { x: 20, y: 30, width: 200, height: 90 });
      for (const style of ["display: none", "visibility: hidden", "opacity: 0"]) {
        await page.evaluate(
          plant,
          `<div data-css="position: absolute"><div role="listbox" data-css="${style}">Lane</div></div>`,
        );
        assert.equal((await page.evaluate(popupsAndPage)).popups.length, before, style);
      }
    }),
);

/** A paragraph of two lines in a box `height` px high, that hides what stands below it. */
const box = (height: number, more = "") =>
  `<p data-css="margin: 0; width: 60px; height: ${height}px; line-height: 20px; overflow: hidden; ${more}">Orchard Kestrel</p>`;

/** A paragraph of three lines in a box two lines high. */
const three = (more: string) =>
  `<p data-css="margin: 0; height: 40px; line-height: 20px; white-space: pre; ${more}">Orchard Kestrel\nBeta\nGamma</p>`;

/** `html` in a box one line high that hides the rest. */
const inside = (html: string, more = "") =>
  `<div data-css="height: 20px; overflow: hidden; ${more}">${html}</div>`;

void test(
  "a line that a box of one height hides is told, and one a box scrolls to is not",
  LIMIT,
  () =>
    onPage("facts-cut", async (page) => {
      const cut = async (html: string) => {
        await page.evaluate(plant, html);
        return (await page.evaluate(hiddenLines)).filter((one) => one.includes("Orchard Kestrel"));
      };
      const before = await page.evaluate(hiddenLines);
      assert.deepEqual(await cut(box(20)), ['p "Orchard Kestrel"']);
      assert.deepEqual(await cut(box(40)), []);
      assert.deepEqual(await cut(box(20, "overflow: auto")), []);
      assert.deepEqual(await cut(box(1)), []);
      const fades = "mask-image: linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0))";
      assert.deepEqual(await cut(box(20, fades)), []);
      // The inner box holds both of its lines, and the outer one hides the second.
      assert.deepEqual(await cut(inside(box(40))), ['div "Orchard Kestrel"']);
      assert.deepEqual(await cut(inside(box(40, "position: fixed"))), []);
      assert.deepEqual(await cut(inside(box(40, "position: absolute"))), []);
      assert.deepEqual(await cut(inside(box(40, "position: absolute"), "position: relative")), [
        'div "Orchard Kestrel"',
      ]);
      const moved = "transform: translateZ(0)";
      assert.deepEqual(await cut(inside(box(40, "position: fixed; top: 0"), moved)), [
        'div "Orchard Kestrel"',
      ]);
      // A box that could scroll or clamp and holds all of its lines leaves them to the outer one.
      const clamp = "display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2";
      for (const more of ["overflow: auto", clamp, "display: inline"])
        assert.deepEqual(
          await cut(inside(box(40, more), "width: 60px")),
          ['div "Orchard Kestrel"'],
          more,
        );
      // What scrolls or clamps some lines out of sight leaves those it shows to the outer box.
      const two = `${clamp}; overflow: hidden`;
      for (const more of ["overflow: auto", two]) {
        assert.deepEqual(
          await cut(inside(three(more))),
          ['div "Orchard Kestrel\nBeta\nGamma"'],
          more,
        );
        assert.deepEqual(await cut(inside(three(more), "height: 40px")), [], more);
      }
      // A row that wraps drops on purpose what does not fit beside the rest, as the undo notice does.
      assert.deepEqual(await cut(inside(box(40), "display: flex; flex-wrap: wrap")), []);
      await page.evaluate(
        plant,
        inside("<pre data-css='margin: 0; line-height: 20px'>\n\n </pre>"),
      );
      assert.deepEqual(await page.evaluate(hiddenLines), before);
    }),
);

void test("the app never came to the front while the tests ran", neverInFront);
