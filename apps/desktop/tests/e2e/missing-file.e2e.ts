// A file the person attached is gone from the disk when the agent's next turn starts (Next 254).
// The feed says so and how to give it again, and the agent is told the name.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts missing-file
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { shownId, toldData } from "./job-steps.ts";
import { appearIn } from "./appear.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "missing");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8).
const NAME = "site-plan.pdf.png";
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0];
const FIRST = { calls: [read, handoff("sensitive_field", "Check the form first.")] };
const DONE = "Read the form, then press Submit.";
const NEXT = { calls: [read, handoff("ready_to_submit", DONE)] };

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, the feed names an attachment that is gone`, LIMIT, async () => {
    const say = messagesOf(language);
    const turns = turnsIn(language, FORM, [FIRST, NEXT]);
    const app = await appWith(`missing-file-${language}`, language, turns);
    const { page, userData } = app;
    try {
      await toFill(page, say, FORM, "handoff");
      await untilEnded(page, "ended");
      const id = shownId(page);
      const sent = await page.evaluate(
        ({ application, name, bytes }) =>
          window.applycalm.sendJobPictures({
            application,
            text: "The form asks about this.",
            pictures: [{ name, bytes: new Uint8Array(bytes) }],
          }),
        { application: id, name: NAME, bytes: PNG },
      );
      assert.deepEqual(sent, { kept: true });
      rmSync(join(userData, "workspace", "attachments", id), { recursive: true });
      await page
        .getByRole("button", { name: say("browser.handBack") })
        .first()
        .click();
      const feed = page.locator("[data-part=feed]");
      const line = feed.getByRole("listitem").filter({ hasText: say("feed.missingFile") });
      await shown(line.getByText(NAME), { timeout: STEP_MS });
      await shown(page.getByText(DONE), { timeout: STEP_MS });
      assert.ok(toldData(userData).at(-1)?.includes(`"missingFiles":["${NAME}"]`));
      for (const appearance of ["light", "dark"] as const) {
        await appearIn(page, appearance);
        await line.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
      }
    } finally {
      await app.close();
    }
  });
}

void test("the app stayed in the background", neverInFront);
