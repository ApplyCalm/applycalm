// A new job goes only to the AI the page names (Next 361). When Settings names another by the time
// Send arrives, nothing starts, and the box gives the words back and says why.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts shown-agent
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { freshFolder, LIMIT, shown, STEP_MS, startApp, watchFront } from "./app.ts";
import { appearIn } from "./appear.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, "..", "..", "dist", "e2e", "shown-agent");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const WORDS = "Orchard Lane, support engineer";

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a job is not sent to an AI the page does not name`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const settings = { language, appearance: "light" } as const;
      const app = await startApp(freshFolder(`shown-agent-${language}`), settings);
      const { page } = app;
      try {
        const box = page.getByRole("textbox", { name: say("composer.label") });
        await shown(box, { timeout: STEP_MS });
        // The page still shows Codex, as a change it has not heard of leaves it.
        await page.evaluate(() => window.applycalm.changeSettings({ piModel: "openai/sample" }));
        await send(page, say, WORDS);
        await shown(page.getByText(say("composer.agentChanged")), { timeout: STEP_MS });
        assert.equal(await box.inputValue(), WORDS);
        assert.deepEqual(await page.evaluate(() => window.applycalm.listApplications()), []);
        for (const appearance of ["light", "dark"] as const) {
          await appearIn(page, appearance);
          await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
        }
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app stayed in the background", neverInFront);
