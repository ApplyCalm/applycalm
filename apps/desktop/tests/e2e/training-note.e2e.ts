// Before the first run, the app says that a personal ChatGPT plan may train on what Codex sends,
// and links to ChatGPT's data controls (PRD, principle 4), on a new application and on the CV
// import, in English and in Arabic. The link opens the person's own browser, so it is never pressed.
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

// Pictures of the note on both screens, for a designer to read (AGENTS.md, rule 30).
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "training");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** Waits for the training note and its link to ChatGPT's data controls in `within`. */
async function noted(page: Page, say: Say, within: string): Promise<void> {
  const screen = page.locator(`[data-screen="${within}"]`);
  await shown(screen.getByText(say("training.note"), { exact: true }), { timeout: STEP_MS });
  await shown(screen.getByRole("button", { name: say("training.link") }), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `in ${language}, ${appearance}, a new application and the CV import say a personal ChatGPT plan may train on what Codex sends, with a link to its data controls`,
      LIMIT,
      async () => {
        const say = messagesOf(language);
        const app = await startApp(freshFolder(`training-${language}-${appearance}`), {
          language,
          appearance,
        });
        try {
          await setPageSize(app.page, { width: 1280, height: 800 });
          await noted(app.page, say, "workspace");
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
          await noted(app.page, say, "cv/import");
          await app.page.screenshot({ path: join(shots, `${language}-${appearance}-import.png`) });
        } finally {
          await app.close();
        }
      },
    );

void test("the app never came to the front while the tests ran", neverInFront);
