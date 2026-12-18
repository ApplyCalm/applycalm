import assert from "node:assert/strict";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, read, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const background = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/browser-activity");
mkdirSync(shots, { recursive: true });

// A second job change forces another read before the outage ends.
async function pinDuringOutage(page: Page, application: string) {
  const icon = page.locator(`a[href$="workspace/${application}"] svg.lucide-pin`);
  for (const pinned of [true, false]) {
    await page.evaluate((input) => window.applycalm.setPinned(input), { application, pinned });
    await shown(icon, { state: pinned ? "visible" : "detached" });
  }
}

for (const language of ["en", "ar"] as const) {
  void test(`Take control returns without another job change in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const fill = { calls: [read, type("First name *", "Rana")], waits: true };
    const app = await appWith(language, language, turnsIn(language, form, [fill]));
    const { page } = app;
    try {
      await toFill(page, say, form);
      const owner = shownId(page);
      const bar = browserBar(page);
      const take = bar.getByRole("button", { name: say("browser.takeControl") });
      const save = bar.getByRole("button", { name: say("browser.saveJob") });
      await shown(take);
      const marker = join(app.userData, "workspace", "fail-browser-activity");
      const reports: string[] = [];
      page.on("pageerror", (error) => reports.push(error.message));
      const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
      writeFileSync(marker, "", { flag: "wx" });
      const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
      await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
      assert.match((await failed).message, /Browser activity unavailable/);
      await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
      await shown(bar.getByRole("status"), { state: "detached" });
      assert.equal(await take.count(), 0);
      assert.equal(await save.isDisabled(), true);
      await attachmentShot(page, join(shots, `${language}-missing.png`));
      unlinkSync(marker);
      await shown(take, { timeout: STEP_MS });
      assert.equal(reports.length, 1);
      await shown(bar.getByText(say("browser.agentDriving")));
      assert.equal(await save.isDisabled(), true);
      await attachmentShot(page, join(shots, `${language}-recovered.png`));
      await take.click();
      await shown(bar.getByText(say("browser.personDriving")));
      await rows.locator(`a[href$="workspace/${owner}"]`).click();
      await untilEnded(page, "ended: tookControl");
      const back = bar.getByRole("button", { name: say("browser.handBack") });
      await shown(back);
      const idleFailure = page.waitForEvent("pageerror", { timeout: STEP_MS });
      writeFileSync(marker, "", { flag: "wx" });
      await pinDuringOutage(page, owner);
      assert.match((await idleFailure).message, /Browser activity unavailable/);
      await shown(back, { state: "detached" });
      assert.equal(await save.isDisabled(), true);
      unlinkSync(marker);
      await shown(back, { timeout: STEP_MS });
      assert.equal(reports.length, 2);
      assert.equal(await save.isEnabled(), true);
      assert.equal(await take.count(), 0);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  });
}

void test("Take control still reaches the last known fill during an outage", LIMIT, async () => {
  const say = messagesOf("en");
  const fill = { calls: [read, type("First name *", "Rana")], waits: true };
  const app = await appWith("known-fill", "en", turnsIn("en", form, [fill]));
  const { page } = app;
  try {
    await toFill(page, say, form);
    const bar = browserBar(page);
    const take = bar.getByRole("button", { name: say("browser.takeControl") });
    await shown(take);
    const marker = join(app.userData, "workspace", "fail-browser-activity");
    const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
    writeFileSync(marker, "", { flag: "wx" });
    await pinDuringOutage(page, shownId(page));
    assert.match((await failed).message, /Browser activity unavailable/);
    await shown(bar.getByRole("status"), { state: "detached" });
    assert.equal(await take.count(), 1);
    assert.equal(
      await bar.getByRole("button", { name: say("browser.saveJob") }).isDisabled(),
      true,
    );
    await take.click();
    await untilEnded(page, "ended: tookControl");
    unlinkSync(marker);
    await shown(bar.getByRole("button", { name: say("browser.handBack") }), { timeout: STEP_MS });
    assert.equal(await take.count(), 0);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front", background);
