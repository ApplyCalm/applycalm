import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { agent, agentEdge, drag, middle, out, wide, widthOf } from "./frame-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "provider-mark",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** Where the button's mark stands beside the account's name, and how it is drawn. */
const markFacts = () => {
  const button = document.querySelector("[data-part=agent-picker]");
  const mark = button?.querySelector("[data-provider-mark]");
  const name = button?.querySelector("bdi");
  if (button == null || mark == null || name == null) throw new Error("The picker has no mark");
  const box = mark.getBoundingClientRect();
  const words = name.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(name);
  const paths = [...mark.querySelectorAll("path")];
  const rtl = getComputedStyle(button).direction === "rtl";
  return {
    before: rtl ? box.left >= words.right : box.right <= words.left,
    readOut: mark.getAttribute("aria-hidden") !== "true",
    size: [box.width, box.height],
    inkOfButton:
      getComputedStyle(mark).fill === getComputedStyle(button).color &&
      paths.some((path) => path.getTotalLength() > 0) &&
      paths.every((path) => getComputedStyle(path).fill === getComputedStyle(button).color),
    nameCut:
      name.scrollWidth > name.clientWidth || range.getBoundingClientRect().width > words.width,
  };
};

const WANTED = { before: true, readOut: false, size: [16, 16], inkOfButton: true, nameCut: false };

async function checkName(page: Page, language: "en" | "ar", account: string) {
  const say = messagesOf(language);
  const snapshot = await page.locator("[data-part=agent-picker]").ariaSnapshot();
  const label = snapshot.split("\n")[0] ?? "";
  assert.ok(label.includes(say("composer.agent")), label);
  assert.ok(label.includes(account), label);
  assert.equal(label.split(say("settings.providers.names.codex")).length - 1, 1, label);
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `the ${language} picker starts with the provider mark in ${appearance} mode`,
      LIMIT,
      async () => {
        const app = await startApp(freshFolder(`provider-mark-${language}-${appearance}`), {
          language,
          appearance,
        });
        try {
          await openScreen(app.page, "workspace/kestrel/agent");
          const button = app.page.locator("[data-part=agent-picker]");
          await shown(button);
          await checkName(app.page, language, "Work");
          assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
          await app.page.screenshot({ path: join(shots, `${language}-${appearance}-usual.png`) });
          await setPageSize(app.page, { width: 960, height: 640 });
          await shown(button.locator("[data-provider-mark]"));
          assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
          await app.page.screenshot({
            path: join(shots, `${language}-${appearance}-smallest.png`),
          });
          await button.locator("[data-provider-mark] path").evaluateAll((paths) => {
            for (const path of paths) path.removeAttribute("d");
          });
          assert.equal((await app.page.evaluate(markFacts)).inkOfButton, false);
        } finally {
          await app.close();
        }
      },
    );

/** Whether the mark shows, whether the name is cut, and how far the agent's words spill. */
const roomFacts = () => {
  const button = document.querySelector("[data-part=agent-picker]");
  const mark = button?.querySelector("[data-provider-mark]");
  const name = button?.querySelector("bdi");
  const words = name?.parentElement;
  if (button == null || mark == null || name == null || words == null) {
    throw new Error("The picker has no mark or name");
  }
  return {
    markShown: mark.getClientRects().length > 0,
    nameCut: name.scrollWidth > name.clientWidth,
    spills: words.scrollWidth - words.clientWidth,
  };
};

// The pane can leave less than a pixel too little space even when rounded widths agree.
async function checkFractionalFit(page: Page) {
  const button = page.locator("[data-part=agent-picker]");
  await button.evaluate((picker) => {
    const room = picker.parentElement;
    if (room === null) throw new Error("Missing space for the picker");
    room.style.maxWidth = `${picker.getBoundingClientRect().width - 0.125}px`;
  });
  await shown(button.locator("[data-provider-mark]"), { state: "hidden" });
  assert.deepEqual(await page.evaluate(roomFacts), { markShown: false, nameCut: false, spills: 0 });
  await button.evaluate((picker) => picker.parentElement?.style.removeProperty("max-width"));
  await shown(button.locator("[data-provider-mark]"));
  assert.deepEqual(await page.evaluate(markFacts), WANTED);
}

async function chooseEffort(page: Page, level: string) {
  const button = page.locator("[data-part=agent-picker]");
  const popup = page.locator("[data-part=agent-popup]");
  await button.click();
  // The default level also has a separate note inside the same radio button.
  const effort = popup.getByRole("radio").getByText(level, { exact: true });
  await shown(effort);
  await effort.click();
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
  await shown(button.getByText(level));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, on the narrowest agent pane the mark gives way before the name is cut`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`provider-mark-narrow-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        await openScreen(app.page, "workspace/kestrel/agent");
        await setPageSize(app.page, { width: 1280, height: 800 });
        const button = app.page.locator("[data-part=agent-picker]");
        await shown(button);
        assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
        const high = say("settings.providers.effort.xhigh");
        await chooseEffort(app.page, high);
        assert.equal(await widthOf(agent(app.page)), 400);
        assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
        await drag(app.page, await middle(agentEdge(app.page)), out(language, -200));
        await wide(app.page, "agent", 360);
        await shown(button.locator("[data-provider-mark]"), { state: "hidden" });
        await checkName(app.page, language, "Work");
        await setPageSize(app.page, { width: 960, height: 640 });
        await wide(app.page, "agent", 360);
        assert.deepEqual(await app.page.evaluate(roomFacts), {
          markShown: false,
          nameCut: false,
          spills: 0,
        });
        await app.page.screenshot({ path: join(shots, `${language}-narrow.png`) });
        // Changing the words can free up space even if the pane stays the same width.
        await chooseEffort(app.page, say("settings.providers.effort.low"));
        await shown(button.locator("[data-provider-mark]"));
        assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
        await checkFractionalFit(app.page);
        await chooseEffort(app.page, high);
        await shown(button.locator("[data-provider-mark]"), { state: "hidden" });
        await drag(app.page, await middle(agentEdge(app.page)), out(language, 200));
        await shown(button.locator("[data-provider-mark]"));
        assert.deepEqual(await app.page.evaluate(markFacts), WANTED);
        await button.click();
        const own = say("composer.ownCodex");
        const option = app.page.getByRole("option", { name: own });
        await shown(option);
        await option.click();
        await app.page.keyboard.press("Escape");
        await shown(button.getByText(own));
        await checkName(app.page, language, own);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
