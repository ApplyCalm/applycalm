// The measured pass of DESIGN.md step 5 on the preview pages, at the usual and the smallest
// window size, in light and dark, in English and Arabic. It keeps a picture of each in
// apps/desktop/dist/e2e/shots for the owner, with review.html, a page of those that wait.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, test } from "node:test";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { measure, measureWithParts, mirrorFaults, watchProblems } from "./measure.ts";
import { SCREENS } from "./measured-screens.ts";
import { approvalFault, approvedFile, approvedPicture, pictureChange } from "./pictures.ts";
import { type Kept, stillPage, takePicture, writeReview } from "./pictures.ts";
import { liesOver, type Part } from "./page-facts.ts";
import { faintFieldFaults, layeredFields, plantFaintFields } from "./plants.ts";

const neverInFront = watchFront();
const SIZES = [
  { name: "usual", width: 1280, height: 800 },
  { name: "smallest", width: 960, height: 640 },
] as const;
const LANGUAGES = ["en", "ar"] as const;
const ENGLISH = { language: "en", appearance: "light" } as const;
const ARABIC = { language: "ar", appearance: "light" } as const;
const kept: Kept = { folder: freshFolder("shots"), taken: [] };
/** How many pictures a whole pass takes: each screen at each size, in two languages, light and dark. */
const PICTURES = SCREENS.length * SIZES.length * LANGUAGES.length * 2;

/** The pages in four parts, each a test of its own, as a pass over all of them outgrew one. */
const QUARTER = Math.ceil(SCREENS.length / 4);
const PARTS = [1, 2, 3, 4].map((part) => ({
  part,
  screens: SCREENS.slice((part - 1) * QUARTER, part * QUARTER),
}));

interface Pass {
  readonly appearance: Appearance;
  readonly part: number;
  readonly screens: readonly string[];
}

interface Measured {
  readonly faults: readonly string[];
  readonly places: ReadonlyMap<string, readonly Part[]>;
}

async function allSettledValues<T>(promises: readonly Promise<T>[]): Promise<T[]> {
  const settled = await Promise.allSettled(promises);
  const errors = settled.flatMap((item) => (item.status === "rejected" ? [item.reason] : []));
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, "Multiple measured passes failed");
  return settled.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
}

async function measureLanguage(
  language: Language,
  { appearance, part, screens }: Pass,
  signal: AbortSignal,
): Promise<Measured> {
  signal.throwIfAborted();
  const faults: string[] = [];
  const places = new Map<string, readonly Part[]>();
  const app = await startApp(freshFolder(`measured-${appearance}-${part}-${language}`), {
    language,
    appearance,
  });
  let closing: Promise<void> | undefined;
  const closeOnce = (): Promise<void> => {
    closing ??= app.close();
    return closing;
  };
  const onAbort = () => {
    void closeOnce();
  };
  signal.addEventListener("abort", onAbort, { once: true });
  if (signal.aborted) onAbort();
  try {
    const problems = watchProblems(app.page);
    for (const screen of screens) {
      for (const size of SIZES) {
        signal.throwIfAborted();
        await setPageSize(app.page, size);
        await openScreen(app.page, screen);
        const where = `${screen}, ${language}, ${appearance}, ${size.name}`;
        const checked = await measureWithParts(app.page);
        faults.push(...checked.faults.map((fault) => `${where}: ${fault}`));
        places.set(`${screen} ${size.name}`, checked.parts);
        const name = `${screen}-${language}-${appearance}-${size.name}`;
        const waits = await takePicture(app.page, kept, name);
        faults.push(...waits.map((fault) => `${where}: ${fault}`));
      }
    }
    faults.push(...problems);
  } finally {
    signal.removeEventListener("abort", onAbort);
    await closeOnce();
  }
  return { faults, places };
}

// Keep peak apps at 2 on <6-core machines and 4 on 6+ cores, matching scripts/e2e.ts.
void describe("measured appearances", { concurrency: availableParallelism() >= 6 ? 2 : 1 }, () => {
  // Also after a pass that failed: the page is how the owner reads what it found.
  after(() => void writeReview(kept, PICTURES));
  const passes = (["light", "dark"] as const).flatMap((appearance) =>
    PARTS.map((each) => ({ ...each, appearance })),
  );
  for (const pass of passes) {
    const name = `every preview page passes the measured pass in ${pass.appearance}, part ${pass.part} of ${PARTS.length}`;
    void test(name, LIMIT, async (t) => {
      const stop = new AbortController();
      const signal = AbortSignal.any([t.signal, stop.signal]);
      const runOne = async (language: Language): Promise<Measured> => {
        try {
          return await measureLanguage(language, pass, signal);
        } catch (error) {
          stop.abort();
          throw error;
        }
      };
      const [english, arabic] = await allSettledValues(LANGUAGES.map(runOne));
      const faults = [...(english?.faults ?? []), ...(arabic?.faults ?? [])];
      for (const [key, parts] of english?.places ?? [])
        faults.push(
          ...mirrorFaults(parts, arabic?.places.get(key) ?? []).map((f) => `${key}: ${f}`),
        );
      assert.deepEqual(faults, []);
    });
  }
});

void test(
  "no menu or overlay lies over the browser's page at the smallest size",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("measured-popups"), ARABIC);
    try {
      await setPageSize(app.page, SIZES[1]);
      await openScreen(app.page, "workspace");
      await app.page.locator("[data-part=sidebar-button]").click();
      await shown(app.page.locator("[data-overlay]"));
      const faults = [...(await measure(app.page))];
      await app.page.locator("[data-overlay] [data-part=person]").click();
      await shown(app.page.locator("[data-part=picker]"));
      faults.push(...(await measure(app.page)));
      await app.page.keyboard.press("Escape");
      await app.page.keyboard.press("Escape");
      await app.page.locator("[data-part=status]").click();
      await shown(app.page.locator("[data-part=picker]"));
      faults.push(...(await measure(app.page)));
      assert.deepEqual(faults, []);
    } finally {
      await app.close();
    }
  },
);

/** A list that keeps a choice in each of its groups holds several at once, as the person's menu does. */
function plantChoices(): void {
  // The same list drawn as a list element still lets several be chosen.
  const kinds = [
    ["div", "Kestrel choices"],
    ["ul", "Kestrel choices as a list"],
  ] as const;
  for (const [tag, label] of kinds) {
    const choices = document.body.appendChild(document.createElement(tag));
    choices.setAttribute("role", "listbox");
    choices.setAttribute("aria-multiselectable", "true");
    choices.setAttribute("aria-label", label);
    for (const words of ["Orchard Lane", "Wrenfield"]) {
      const choice = choices.appendChild(document.createElement(tag === "ul" ? "li" : "div"));
      choice.setAttribute("role", "option");
      choice.setAttribute("aria-selected", "true");
      choice.textContent = words;
    }
  }
}

/** Two choices in one group of a list that takes several, and two current pages in one rail. */
function plantCrowdedChoices(): void {
  const choices = document.body.appendChild(document.createElement("div"));
  Object.assign(choices, { role: "listbox", ariaMultiSelectable: "true", ariaLabel: "Wren list" });
  const group = choices.appendChild(document.createElement("div"));
  Object.assign(group, { role: "group", ariaLabel: "Wren group" });
  const rail = document.body.appendChild(document.createElement("nav"));
  Object.assign(rail, { ariaMultiSelectable: "true", ariaLabel: "Heron rail" });
  for (const words of ["Orchard Lane", "Wrenfield"]) {
    const choice = group.appendChild(document.createElement("div"));
    Object.assign(choice, { role: "option", ariaSelected: "true", textContent: words });
    const page = rail.appendChild(document.createElement("a"));
    Object.assign(page, { href: "#", ariaCurrent: "page", textContent: words });
  }
}

function plantFaults(): void {
  const pane = document.querySelector("[data-part=agent]") ?? document.body;
  const add = (tag: string, text: string) => {
    const element = document.createElement(tag);
    element.textContent = text;
    pane.prepend(element);
    return element;
  };
  add("h1", "A second first-level heading");
  add("p", "Tiny").style.fontSize = "10px";
  add("p", "Applied 2026-11-17");
  Object.assign(add("p", "Faint words"), { id: "planted-words" }).style.color = "#e6e6e6";
  add("p", "Bold words").style.fontWeight = "700";
  pane.prepend(document.createElement("button"));
  const cut = add("p", "A line far too long for the narrow box it sits in");
  Object.assign(cut.style, { width: "40px", overflow: "hidden", whiteSpace: "nowrap" });
  // An English title in a right-to-left line loses its beginning to the ellipsis.
  const title = add("p", "");
  Object.assign(title.style, {
    width: "80px",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  });
  title.dir = "rtl";
  title.append(Object.assign(document.createElement("bdi"), { textContent: "An English title" }));
  // A short line in the other direction, left at its own start: the page's far edge.
  add("p", "سطر عربي قصير").dir = "auto";
  // The same in a bdi laid out as a block, as a flex item is.
  const block = document.createElement("bdi");
  block.style.display = "block";
  block.textContent = "بند عربي";
  pane.prepend(block);
  const over = add("p", "Over the product's name");
  const brand = document.querySelector("[data-part=brand] > .text-heading");
  if (brand === null) throw new Error("The page shows no product name to cover");
  const name = document.createRange();
  name.selectNodeContents(brand);
  const { top, left } = name.getBoundingClientRect();
  Object.assign(over.style, { position: "fixed", top: `${top}px`, left: `${left}px` });
  for (const link of document.querySelectorAll("nav a")) link.setAttribute("aria-current", "page");
  const icon = document.querySelector("svg");
  if (icon !== null) icon.style.color = "#eeeeee";
  const small = document.querySelectorAll<SVGElement>("svg.lucide")[1];
  if (small !== undefined) Object.assign(small.style, { width: "14px", height: "14px" });
  const form = document.createElement("form");
  for (const field of [document.createElement("input"), document.createElement("input")]) {
    field.setAttribute("aria-label", "Email");
    form.append(field);
  }
  pane.prepend(form);
  const overlay = document.createElement("div");
  overlay.dataset["overlay"] = "";
  Object.assign(overlay.style, { position: "fixed", inset: "0", pointerEvents: "none" });
  document.body.append(overlay);
  console.error("A planted error");
}

void test("the measured pass reports each fault planted in a page", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-planted"), ENGLISH);
  try {
    const problems = watchProblems(app.page);
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace");
    await app.page.evaluate(plantFaults);
    await app.page.evaluate(plantChoices);
    await app.page.evaluate(plantCrowdedChoices);
    await app.page.evaluate(plantFaintFields);
    await app.page.evaluate(() => fetch("./missing.js").then(() => undefined));
    for (const name of layeredFields)
      assert.ok(await app.page.evaluate(liesOver, [`#over-${name}`, `#planted-${name}`] as const));
    const faults = [...(await measure(app.page)), ...problems];
    const expected = [
      /^2 first-level headings/,
      /^Text under 12 px/,
      /^Weight 700 outside the open application's role: "Bold words"/,
      /machine's form: "Applied 2026-11-17"/,
      /^axe color-contrast: .*#planted-words/,
      ...faintFieldFaults,
      /^axe button-name/,
      /^Cut off or scrolls sideways: p "A line far too long/,
      /^Cut at its beginning: p "An English title"/,
      /^Starts at the far edge: p "سطر عربي قصير"/,
      /^Starts at the far edge: bdi "بند عربي"/,
      /^"Over the product's name" sits over "ApplyCalm"$|^"ApplyCalm" sits over "Over the product's name"$/,
      /^More than one current entry in (?!Wren group$|Heron rail$)/,
      /^More than one current entry in Wren group$/,
      /^More than one current entry in Heron rail$/,
      /has a contrast of/,
      /^Icons in 2 sizes: 14, 16 px/,
      /^Two fields labelled "Email"/,
      /^A popup lies over the page/,
      /^Console error: A planted error/,
      /^404: .*missing\.js/,
    ];
    for (const pattern of expected)
      assert.ok(
        faults.some((fault) => pattern.test(fault)),
        `${pattern} in\n${faults.join("\n")}`,
      );
    assert.ok(!faults.some((fault) => fault.includes("Kestrel choices")), faults.join("\n"));
  } finally {
    await app.close();
  }
});

void test("an empty field the person's menu covers is weighed by the pass", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-covered"), ARABIC);
  try {
    await setPageSize(app.page, SIZES[1]);
    await openScreen(app.page, "workspace");
    await app.page.locator("[data-part=sidebar-button]").click();
    await shown(app.page.locator("[data-overlay]"));
    await app.page.locator("[data-overlay] [data-part=person]").click();
    await shown(app.page.locator("[data-part=picker]"));
    assert.ok(await app.page.evaluate(liesOver, ["[data-part=picker]", "#composer"] as const));
    assert.deepEqual(await measure(app.page), []);
    const box = app.page.locator("#composer");
    await box.evaluate((field) => field.style.setProperty("color", "#e6e6e6"));
    const faint = /^Text under 4\.5 to 1: #composer is rgb\(230, 230, 230\) on rgb\([^\n]*$/;
    assert.match((await measure(app.page)).join("\n"), faint);
  } finally {
    await app.close();
  }
});

void test("words a sheet covers stay hidden when the page is inert", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-inert"), ENGLISH);
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace");
    // A sheet over the page's words, as the sidebar is in a narrow window, and all of it inert, as
    // the page is behind an open dropdown (Question 82).
    await app.page.evaluate(() => {
      const sheet = document.createElement("div");
      sheet.textContent = "Harrow sheet ".repeat(60);
      sheet.style.cssText =
        "position: fixed; inset: 0 auto 0 0; width: 40vw; z-index: 20; font-size: 14px; " +
        "color: rgb(51, 51, 51); background: rgb(247, 246, 242);";
      document.body.firstElementChild?.append(sheet);
      // Words too small under the sheet and beside it, so a reader blind to an inert page is found.
      for (const [words, side] of [
        ["Rowan under", "left"],
        ["Rowan beside", "right"],
      ] as const) {
        const small = document.createElement("p");
        small.textContent = words;
        small.style.cssText = `position: fixed; top: 50vh; ${side}: 16px; z-index: 10; font-size: 10px;`;
        document.body.firstElementChild?.prepend(small);
      }
      for (const part of document.body.children) if (part instanceof HTMLElement) part.inert = true;
    });
    const faults = await measure(app.page);
    assert.ok(!faults.some((fault) => fault.includes("Harrow sheet")), faults.join("\n"));
    const small = faults.filter((fault) => fault.includes("Rowan"));
    assert.deepEqual(small, ['Text under 12 px (10 px): "Rowan beside"']);
  } finally {
    await app.close();
  }
});

void test(
  "the picture comparison reports a picture that differs from its approved one",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("measured-compare"), ENGLISH);
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/kestrel");
      await app.page.evaluate(stillPage);
      const picture = await app.page.screenshot();
      const own = approvedPicture("workspace/kestrel-en-light-usual");
      const other = approvedPicture("workspace/saffron-en-light-usual");
      assert.equal(await pictureChange(app.page, picture, own), undefined);
      const change = await pictureChange(app.page, picture, other);
      assert.match(change ?? "", /^\d+ pixels differ, from \(\d+, \d+\) to \(\d+, \d+\)$/);
      assert.equal(
        await approvalFault(app.page, picture, "workspace/kestrel-en-light-usual"),
        undefined,
      );
      // A page with no approved picture yet is one fault, so the pass still measures the rest.
      assert.equal(
        await approvalFault(app.page, picture, "workspace/nowhere-en-light-usual"),
        "no approved picture yet",
      );
    } finally {
      await app.close();
    }
  },
);

void test("the pass keeps a page of the pictures that wait", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-review"), ENGLISH);
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace/kestrel");
    const own: Kept = { folder: freshFolder("measured-review-shots"), taken: [] };
    // Another screen's approved picture, so this one differs from it on every machine.
    for (const name of ["workspace/nowhere-en-light-usual", "workspace/saffron-en-light-usual"])
      assert.equal((await takePicture(app.page, own, name)).length, 1);
    const file = writeReview(own, 3);
    assert.equal(file, join(own.folder, "review.html"));
    const page = readFileSync(file, "utf8");
    assert.match(page, /took 2 of its 3 pictures.*2 wait.*1 differ.*1 have none/s);
    const links = [...page.matchAll(/ (?:src|href)="([^"#]+)"/g)].map(([, link]) =>
      resolve(own.folder, decodeURIComponent(link ?? "")),
    );
    // The new picture and its link; the changed one and its approved picture, each also linked
    // and laid over the other.
    assert.equal(links.length, 8);
    const now = ["nowhere", "saffron"].map((screen) =>
      join(own.folder, "workspace", `${screen}-en-light-usual.png`),
    );
    const files = [...now, approvedFile("workspace/saffron-en-light-usual")];
    assert.deepEqual(new Set(links), new Set(files));
    // The pass above wrote its own page, of every picture it had taken by then.
    const whole = kept.written === PICTURES ? "" : ` of its ${PICTURES}`;
    const passed = readFileSync(join(kept.folder, "review.html"), "utf8");
    assert.ok(passed.includes(`The measured pass took ${kept.written}${whole} pictures`));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
