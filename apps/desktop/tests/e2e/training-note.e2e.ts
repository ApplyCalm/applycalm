// Before the first run, the app says that a personal ChatGPT plan may train on what Codex sends,
// and links to ChatGPT's data controls (PRD, principle 4), on a new application and on the CV
// import, in English and in Arabic. The link opens the person's own browser, so it is never pressed.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { dropFile, dropFiles } from "./cv-drop.ts";
import { messagesOf, type Say } from "./messages.ts";
import { linksOf } from "./notice-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();

// Pictures of the note on both screens, for a designer to read (AGENTS.md, rule 30).
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "training");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const DATA_CONTROLS = "https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt";

/** Waits for the training note in `within`, whose link opens ChatGPT's data controls. */
async function noted(page: Page, say: Say, within: string, userData: string): Promise<void> {
  const screen = page.locator(`[data-screen="${within}"]`);
  await shown(screen.getByText(say("training.note"), { exact: true }), { timeout: STEP_MS });
  const link = screen.getByRole("button", { name: say("training.link") });
  await shown(link, { timeout: STEP_MS });
  const before = linksOf(userData).length;
  await link.click();
  const opened = await until("the data controls", () => linksOf(userData)[before]?.href);
  assert.equal(opened, DATA_CONTROLS);
}

const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language}, ${appearance}, a new application and the CV import say a personal ChatGPT plan may train on what Codex sends, with a link to its data controls`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`training-${language}-${appearance}`);
      const app = await startApp(userData, {
        language,
        appearance,
      });
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await noted(app.page, say, "workspace", userData);
        await app.page.screenshot({ path: join(shots, `${language}-${appearance}-new.png`) });
        await app.page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.cv") })
          .click();
        await app.page.getByRole("button", { name: say("cvs.add") }).click();
        await dropFile(app.page, "lina.pdf");
        await shown(app.page.getByText(say("import.readyNote"), { exact: true }), {
          timeout: STEP_MS,
        });
        await noted(app.page, say, "cv/import", userData);
        await app.page.screenshot({ path: join(shots, `${language}-${appearance}-import.png`) });
      } finally {
        await app.close();
      }
    },
  );

// The note stands above the files, so ten of them on the smallest window cannot push it out of
// sight while Read my CVs waits in the header (council on #213).
void test("on the smallest window, ten CVs leave the training note in sight", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("training-ten"), {
    language: "en",
    appearance: "light",
  });
  try {
    await app.page
      .locator("[data-part=sidebar]")
      .getByRole("link", { name: say("frame.cv") })
      .click();
    await app.page.getByRole("button", { name: say("cvs.add") }).click();
    await shown(app.page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
    await setPageSize(app.page, { width: 960, height: 640 });
    await dropFiles(
      app.page,
      Array.from({ length: 10 }, (_, at) => `lina-${String(at + 1)}.pdf`),
    );
    await shown(app.page.getByText(say("import.read"), { exact: true }).nth(9), {
      timeout: STEP_MS,
    });
    await shown(app.page.getByRole("button", { name: say("import.find") }), { timeout: STEP_MS });
    const note = app.page
      .locator('[data-screen="cv/import"]')
      .getByText(say("training.note"), { exact: true });
    await shown(note, { timeout: STEP_MS });
    const inSight = await note.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top !== null && element.contains(top);
    });
    assert.equal(inSight, true);
    await app.page.screenshot({ path: join(shots, "en-light-ten.png") });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
