// The form server and the harness use made-up data. Only the person's press sends the form.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, handoff, read, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const form = `${forms.pageUrl("person-sends")}#script=/sent/broken`;
const posts = () =>
  forms.requests.filter((r) => r.method === "POST" && r.path === "/sent/broken").length;
const shots = join(import.meta.dirname, "../../dist/e2e/hand-back-sent");
mkdirSync(shots, { recursive: true });
const next = "I filled the rest. Check it before you submit.";
const pause = { calls: [read, handoff("button_needs_human", "Check the last step.")] };
const finish = { calls: [read, handoff("ready_to_submit", next)] };
const status = (page: Page) =>
  page.evaluate(async () => (await window.applycalm.listApplications())[0]?.status);

async function asks(page: Page, say: Say) {
  const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
  await shown(back);
  await back.click();
  const dialog = page.getByRole("dialog", { name: say("browser.didItArrive") });
  await shown(dialog, { timeout: STEP_MS });
  const cancel = dialog.getByRole("button", { name: say("commands.cancel") });
  await shown(cancel);
  assert.ok(await cancel.evaluate((button) => document.activeElement === button));
  return { back, dialog, cancel };
}

for (const language of ["en", "ar"] as const)
  for (const look of ["light", "dark"] as const)
    void test(`Hand back after an uncertain send in ${language}, ${look}`, LIMIT, async () => {
      const label = `${language}-${look}`;
      const turns = turnsIn(language, form, [pause, finish]);
      const app = await appWith(`sent-back-${label}`, language, turns, look);
      const { page } = app;
      const say = messagesOf(language);
      const before = posts();
      try {
        await toFill(page, say, form, "handoff");
        await untilEnded(page, "ended");
        const tab = tabPage(app, form);
        await tab.getByRole("button", { name: "Submit application" }).click();
        await shown(page.locator('[data-part="sent-form"]').last(), { timeout: STEP_MS });
        const runs = await endings(page);
        await page.screenshot({ path: join(shots, `${label}-before.png`) });
        const { back, dialog, cancel } = await asks(page, say);
        await page.screenshot({ path: join(shots, `${label}-after.png`) });
        if (language === "en") await cancel.click();
        else await cancel.press("Escape");
        await shown(dialog, { state: "hidden" });
        await shown(back);
        assert.equal(await status(page), "needsYou");
        assert.deepEqual(await endings(page), runs);
        assert.ok(await back.evaluate((button) => document.activeElement === button));
        const again = await asks(page, say);
        if (look === "light") {
          await again.dialog.getByRole("button", { name: say("browser.continueFilling") }).click();
          await shown(page.getByText(next), { timeout: STEP_MS });
          await untilEnded(page, "ended", runs.length + 1);
          assert.equal((await endings(page)).length, runs.length + 1);
        } else {
          await again.dialog.getByRole("button", { name: say("browser.itArrived") }).click();
          await until("Applied", async () =>
            (await status(page)) === "applied" ? true : undefined,
          );
          assert.deepEqual(await endings(page), runs);
        }
        assert.equal(posts(), before + 1);
      } finally {
        await app.close();
      }
    });

void test("the app never came to the front while the tests ran", neverInFront);
