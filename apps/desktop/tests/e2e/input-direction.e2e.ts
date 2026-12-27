import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Locator } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";
import { attachmentShot } from "./fit-steps.ts";
import { fieldOf, openFind } from "./find-steps.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/input-direction");
mkdirSync(shots, { recursive: true });

const direction = (field: Locator) =>
  field.evaluate((node) => {
    const layout = getComputedStyle(node).direction;
    const caret = node.matches(":dir(rtl)") ? "rtl" : "ltr";
    return layout === caret ? layout : `${layout} with ${caret} caret`;
  });

async function directions(field: Locator) {
  await shown(field);
  const seen = [await direction(field)];
  for (const text of ["(", "2026", "  -", "٢٣", "(خريطة", "42 Map", "42", ""]) {
    await field.fill(text);
    seen.push(await direction(field));
  }
  return seen;
}

async function addressDirections(field: Locator) {
  await shown(field);
  const empty = await direction(field);
  await field.fill("https://map.example.invalid/");
  const url = await direction(field);
  await field.fill("");
  return [empty, url, await direction(field)];
}

/** What `directions` gives on a page that starts on the `start` side. */
const expectedIn = (start: "ltr" | "rtl") => [
  start,
  start,
  start,
  start,
  start,
  "rtl",
  "ltr",
  start,
  start,
];

void test("in ar, only the address itself always reads from the left", LIMIT, async () => {
  const app = await startApp(freshFolder("address-ar"), { language: "ar", appearance: "light" });
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 800 });
    const field = page.getByRole("textbox", { name: messagesOf("ar")("browser.address") });
    const live = await addressDirections(field);
    await attachmentShot(page, join(shots, "ar-address.png"));
    await openScreen(page, "workspace/new");
    const preview = await addressDirections(field);
    const address = ["rtl", "ltr", "rtl"];
    assert.deepEqual({ live, preview }, { live: address, preview: address });
  } finally {
    await app.close();
  }
});

for (const language of ["ar", "en"] as const) {
  const start = language === "ar" ? "rtl" : "ltr";
  const expected = expectedIn(start);
  const say = messagesOf(language);
  const appearance = language === "ar" ? "light" : "dark";

  void test(
    `in ${language}, search and the composer start on the page's side again after clearing`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`direction-${language}`), { language, appearance });
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 800 });
        const search = page.locator("[data-part=sidebar-dock]").getByRole("searchbox");
        const sidebar = await directions(search);
        await attachmentShot(page, join(shots, `${language}-search.png`));
        await openScreen(page, "workspace/kestrel/agent");
        const composer = await directions(page.locator("#composer"));
        await attachmentShot(page, join(shots, `${language}-workspace.png`));
        await page.locator("[data-part=agent-picker]").click();
        const searchModels = page.locator("[data-part=agent-popup]").getByRole("combobox");
        const picker = await directions(searchModels);
        await searchModels.fill("2026");
        await attachmentShot(page, join(shots, `${language}-digits.png`));
        await searchModels.fill("");
        await searchModels.press("Escape");
        await shown(searchModels, { state: "hidden" });
        await openFind(page, say);
        const find = await direction(fieldOf(page, say));
        assert.deepEqual(
          { sidebar, composer, picker, find },
          { sidebar: expected, composer: expected, picker: expected, find: start },
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in ar, empty profile fields follow the interface and typed words keep their direction",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("direction-profile-ar"), {
      language: "ar",
      appearance: "light",
    });
    try {
      const { page } = app;
      await openScreen(page, "profile/lumen-atlas/new");
      const text = await directions(
        page.getByRole("textbox", { name: messagesOf("ar")("entry.text") }),
      );
      const skills = await directions(
        page.getByRole("textbox", { name: messagesOf("ar")("entry.skills") }),
      );
      assert.deepEqual({ text, skills }, { text: expectedIn("rtl"), skills: expectedIn("rtl") });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
