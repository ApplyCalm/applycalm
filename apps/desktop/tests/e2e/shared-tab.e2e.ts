import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, read, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/shared-tab");
mkdirSync(shots, { recursive: true });
const fill = { calls: [read, type("First name *", "Rana")], waits: true };
const other = {
  calls: firstTurnCalls(form).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, role: "Map Designer" } } : call,
  ),
};

const rows = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.workingOn") });

async function startNew(page: Page, say: Say) {
  await rows(page, say)
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
}

async function checkControl(page: Page, say: Say, name: string) {
  const bar = browserBar(page);
  const take = bar.getByRole("button", { name: say("browser.takeControl") });
  const save = bar.getByRole("button", { name: say("browser.saveJob") });
  await shown(bar.getByRole("status"));
  await attachmentShot(page, join(shots, name + ".png"));
  assert.equal(await bar.getByRole("status").innerText(), say("browser.agentDriving"));
  assert.equal(await save.isDisabled(), true);
  assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
  assert.equal(
    await page.getByRole("button", { name: say("composer.stop"), exact: true }).count(),
    0,
  );
  await take.click({ timeout: STEP_MS });
  await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
  await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
  assert.equal(await take.count(), 0);
  assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  for (const destination of ["new", "saved"]) {
    const name = `${language}-${destination}`;
    void test(`Take control follows the fill across applications in ${name}`, LIMIT, async () => {
      const turns = turnsIn(language, form, [fill]);
      const saved = destination === "saved";
      const app = await appWith(
        name,
        language,
        saved ? [other, ...turns] : turns,
        saved ? "light" : "dark",
      );
      const { page } = app;
      try {
        if (saved) {
          await send(page, say, forms.pageUrl("employer"));
          await siteCard(page, say, form);
          await untilEnded(page, "ended");
          await startNew(page, say);
        }
        await toFill(page, say, form);
        const owner = shownId(page);
        await shown(browserBar(page).getByRole("button", { name: say("browser.takeControl") }));
        if (saved) {
          await rows(page, say)
            .getByRole("link", { name: /Map Designer/ })
            .click();
          await siteCard(page, say, form);
          assert.notEqual(shownId(page), owner);
        } else await startNew(page, say);
        await checkControl(page, say, name);
        await rows(page, say).locator(`a[href$="workspace/${owner}"]`).click();
        await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
        await untilEnded(page, "ended: tookControl");
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    });
  }
}

void test("a late Take control cannot interrupt a later fill of the same job", LIMIT, async () => {
  const app = await appWith("late-take", "en", turnsIn("en", form, [fill, fill]));
  const say = messagesOf("en");
  const { page } = app;
  try {
    await toFill(page, say, form);
    const id = shownId(page);
    const bar = browserBar(page);
    const take = bar.getByRole("button", { name: say("browser.takeControl") });
    const activity = () => page.evaluate((job) => window.applycalm.getJobActivity(job), id);
    const first = await activity();
    assert.ok(first.turnId !== undefined);
    await take.click();
    await untilEnded(page, "ended: tookControl");
    await bar.getByRole("button", { name: say("browser.handBack") }).click();
    await shown(take, { timeout: STEP_MS });
    const next = await activity();
    assert.notEqual(next.turnId, first.turnId);
    assert.equal(next.drives, true);
    await page.evaluate(({ job, turn }) => window.applycalm.takeControl(job, turn), {
      job: id,
      turn: first.turnId,
    });
    assert.deepEqual(await activity(), next);
    await take.click();
    await untilEnded(page, "ended: tookControl");
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
