import assert from "node:assert/strict";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { agentEdge, drag, middle, out, wide } from "./frame-steps.ts";
import { browserBar, read, SUMMARY, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot, importCvs, toFitCard } from "./fit-steps.ts";
import { shownId, untilKind } from "./job-steps.ts";
import { ANSWER, WHY } from "./question-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { within } from "./waits.ts";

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

async function newWorkspace(page: Page, say: Say) {
  const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
  await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
  return rows;
}

async function checkOutage(page: Page, say: Say) {
  const bar = browserBar(page);
  const save = bar.getByRole("button", { name: say("browser.saveJob") });
  assert.equal(await save.isDisabled(), true);
  const outage = bar.getByRole("alert");
  await shown(outage, { timeout: STEP_MS });
  assert.equal(await outage.textContent(), say("browser.activityUnavailable"));
  assert.equal(await outage.locator('svg[aria-hidden="true"]').count(), 1);
  assert.equal(await save.isDisabled(), true);
}

async function checkAddress(page: Page, say: Say) {
  const address = browserBar(page).getByRole("textbox", { name: say("browser.address") });
  assert.ok(
    await address.evaluate((input) => {
      const style = getComputedStyle(input);
      return (
        input.clientWidth >
        parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd)
      );
    }),
    "The address field has no room for text",
  );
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
      const rows = await newWorkspace(page, say);
      await shown(take);
      const marker = join(app.userData, "workspace", "fail-browser-activity");
      const reports: string[] = [];
      page.on("pageerror", (error) => reports.push(error.message));
      const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
      writeFileSync(marker, "", { flag: "wx" });
      // A fresh renderer has never seen a turn id. It must wait for a successful read.
      await page.reload();
      assert.match((await failed).message, /Browser activity unavailable/);
      await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
      await shown(bar.getByRole("status"), { state: "detached" });
      assert.equal(await take.count(), 0);
      const outage = bar.getByRole("alert");
      await checkOutage(page, say);
      await attachmentShot(page, join(shots, `${language}-missing.png`));
      unlinkSync(marker);
      await shown(take, { timeout: STEP_MS });
      await shown(outage, { state: "detached" });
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
      await checkOutage(page, say);
      unlinkSync(marker);
      await shown(back, { timeout: STEP_MS });
      await shown(outage, { state: "detached" });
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

for (const language of ["en", "ar"] as const) {
  void test(
    `a known fill stays reachable across a workspace switch in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      const app = await appWith("switch-" + language, language, turnsIn(language, form, [fill]));
      const { page } = app;
      try {
        await toFill(page, say, form);
        const owner = shownId(page);
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take);
        const marker = join(app.userData, "workspace", "fail-browser-activity");
        writeFileSync(marker, "", { flag: "wx" });
        const rows = await newWorkspace(page, say);
        await checkOutage(page, say);
        await attachmentShot(page, join(shots, language + "-switch.png"));
        assert.equal(await take.count(), 1);
        await take.click();
        await shown(take, { state: "detached" });
        await rows.locator(`a[href$="workspace/${owner}"]`).click();
        await untilEnded(page, "ended: tookControl");
        await checkOutage(page, say);
        assert.equal(await take.count(), 0);
        const back = bar.getByRole("button", { name: say("browser.handBack") });
        assert.equal(await back.count(), 0);
        unlinkSync(marker);
        await shown(back, { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `Take control reaches the last known fill in the narrowest pane in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      const app = await appWith(
        "known-fill-" + language,
        language,
        turnsIn(language, form, [fill]),
      );
      const { page } = app;
      try {
        await toFill(page, say, form);
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take);
        await setPageSize(page, { width: 1200, height: 800 });
        await drag(page, await middle(agentEdge(page)), out(language, 150));
        await wide(page, "browser", 480);
        const area = bar.locator('[data-part="page"]');
        const before = await area.boundingBox();
        assert.ok(before);
        // Capture the first render without a driving mark, even if the retry runs before Playwright.
        const first = await bar.evaluateHandle((node) => {
          const result = Promise.withResolvers<boolean>();
          const watch = new MutationObserver(() => {
            if (node.querySelector('[role="status"]')) return;
            watch.disconnect();
            result.resolve(node.querySelector('[role="alert"]') !== null);
          });
          watch.observe(node, { childList: true, subtree: true });
          return { alert: result.promise };
        });
        const marker = join(app.userData, "workspace", "fail-browser-activity");
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        writeFileSync(marker, "", { flag: "wx" });
        await pinDuringOutage(page, shownId(page));
        assert.match((await failed).message, /Browser activity unavailable/);
        await shown(bar.getByRole("status"), { state: "detached" });
        const alert = first.evaluate((render) => render.alert);
        assert.equal(await within(alert, "The bar never drew without the driving mark"), false);
        await first.dispose();
        assert.equal(await take.count(), 1);
        await checkOutage(page, say);
        await attachmentShot(page, join(shots, language + "-narrow.png"));
        await checkAddress(page, say);
        assert.deepEqual(await area.boundingBox(), before, "The notice moved the live form");
        await take.click();
        await untilEnded(page, "ended: tookControl");
        await shown(take, { state: "detached", timeout: STEP_MS });
        unlinkSync(marker);
        await shown(bar.getByRole("button", { name: say("browser.handBack") }), {
          timeout: STEP_MS,
        });
        assert.equal(await take.count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

for (const start of ["approval", "answer"]) {
  void test(
    `Take control follows a fill started by an ${start} during an outage`,
    LIMIT,
    async () => {
      const say = messagesOf("en");
      const endsWhen = join(freshFolder("ask-" + start), "finish");
      const ask = {
        calls: [read, { name: "ac_ask_user", arguments: { question: WHY } }],
        endsWhen,
      };
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      const turns = start === "answer" ? [ask, fill] : [fill];
      const app = await appWith("outage-" + start, "en", turnsIn("en", form, turns));
      const { page } = app;
      const marker = join(app.userData, "workspace", "fail-browser-activity");
      const bar = browserBar(page);
      const take = bar.getByRole("button", { name: say("browser.takeControl") });
      try {
        if (start === "answer") {
          await toFill(page, say, form, "question");
          await shown(take);
          const application = shownId(page);
          writeFileSync(marker, "");
          await pinDuringOutage(page, application);
          await checkOutage(page, say);
          // The asking turn still works, so its card has not appeared yet.
          await page.evaluate((answer) => window.applycalm.answerQuestion(answer), {
            application,
            number: 1,
            text: ANSWER,
            save: false,
          });
          writeFileSync(endsWhen, "");
        } else {
          await importCvs(page);
          const fit = await toFitCard(page, say, { link: form, form });
          await fit.getByRole("button", { name: say("fit.tailor") }).click();
          await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
          writeFileSync(marker, "");
          await page.getByRole("button", { name: say("workspace.approveCv") }).click();
        }
        await untilKind(page, "filled");
        await checkOutage(page, say);
        await shown(take);
        await take.click();
        await untilEnded(page, "ended: tookControl");
        await shown(take, { state: "detached" });
      } finally {
        writeFileSync(endsWhen, "");
        await app.close();
      }
    },
  );
}

void test("the app never came to the front", background);
