import assert from "node:assert/strict";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, read, toFill, turnsIn, type, untilEnded } from "./fill-steps.ts";
import {
  appWith,
  attachmentShot,
  FIT_TURN,
  fitCard,
  IMPORT_TURN,
  importCvs,
  toFitCard,
} from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId, siteCard, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, drop, held, paste, png, refusal } from "./picture-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");
const turns = [IMPORT_TURN, { calls: firstTurnCalls(form) }, FIT_TURN];
const shots = join(import.meta.dirname, "../../dist/e2e/workspace-read");
mkdirSync(shots, { recursive: true });
const draft = "Keep this draft";

// A file in place of the attachments directory prevents the next read of this job.
async function blockRead(page: Page, say: Say, folder: string) {
  await importCvs(page);
  await toFitCard(page, say, { link, form });
  await page.locator("#composer").fill(draft);
  await shown(page.getByRole("button", { name: say("composer.send"), disabled: false }));
  return blockAttachments(folder, shownId(page));
}

function blockAttachments(folder: string, id: string) {
  const pictures = join(folder, "workspace", "attachments");
  mkdirSync(pictures, { recursive: true });
  const file = join(pictures, id);
  writeFileSync(file, "", { flag: "wx" });
  return () => unlinkSync(file);
}

async function reopen(page: Page, say: Say, id: string) {
  const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
  await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shown(page.locator("[data-part=feed]"), { state: "hidden" });
  await rows.locator(`a[href$="workspace/${id}"]`).click();
  await shown(page.getByText(say("workspace.readFailed"), { exact: true }));
}

async function recover(page: Page, say: Say, unblock: () => void) {
  const sendButton = page.getByRole("button", { name: say("composer.send") });
  assert.equal(await sendButton.isDisabled(), true);
  assert.equal(await sendButton.getAttribute("title"), say("composer.off.unavailable"));
  const retry = page.getByRole("button", { name: say("workspace.reload"), exact: true });
  await shown(retry, { timeout: STEP_MS });
  assert.notEqual(await retry.textContent(), say("run.tryAgain"));
  assert.ok((await sendButton.getAttribute("title"))?.includes(await retry.innerText()));
  unblock();
  await retry.press("Enter");
  await shown(page.locator("[data-part=agent-picker]"));
  await fitCard(page, say);
  assert.equal(await page.locator("#composer").inputValue(), draft);
  assert.equal(await sendButton.isEnabled(), true);
  assert.equal(await sendButton.getAttribute("title"), say("composer.send"));
  assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
  assert.equal(await retry.count(), 0);
}

async function darkOption(page: Page, say: Say) {
  await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
  await page
    .getByRole("navigation", { name: say("settings.sections") })
    .getByRole("link", { name: say("settings.general.title"), exact: true })
    .click();
  const dark = page
    .getByRole("radiogroup", { name: say("settings.appearance.label") })
    .getByRole("radio", { name: say("settings.appearance.dark"), exact: true });
  await shown(dark);
  return dark;
}

async function closeSettings(page: Page, say: Say) {
  await page.getByRole("button", { name: say("settings.close") }).click();
  await shown(page.locator("[data-page-window]"), { state: "hidden" });
}

async function failRefresh(page: Page, say: Say, id: string) {
  const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
  await page.evaluate(
    (application) => window.applycalm.setPinned({ application, pinned: true }),
    id,
  );
  await failed;
  await shown(page.getByText(say("workspace.refreshFailed"), { exact: true }));
}

async function refreshAfterTake(page: Page, say: Say, folder: string, language: string) {
  const handBack = browserBar(page).getByRole("button", { name: say("browser.handBack") });
  await shown(handBack);
  const id = shownId(page);
  const unblock = blockAttachments(folder, id);
  await failRefresh(page, say, id);
  assert.equal(await handBack.count(), 0);
  await attachmentShot(page, join(shots, `${language}-hand-back.png`));
  unblock();
  await page.getByRole("button", { name: say("workspace.reload") }).click();
  await shown(handBack);
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const reading = { calls: firstTurnCalls(form).slice(0, 3), waits: true };
  for (const open of [true, false]) {
    void test(
      `Stop follows a reading turn after a failed ${open ? "open" : "refresh"} in ${language}`,
      LIMIT,
      async () => {
        const app = await appWith(
          `stop-${open}-${language}`,
          language,
          [reading],
          open ? "dark" : "light",
        );
        const { page } = app;
        try {
          await send(page, say, link);
          await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
          const id = shownId(page);
          const unblock = blockAttachments(app.userData, id);
          const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
          if (open) {
            await reopen(page, say, id);
            await attachmentShot(page, join(shots, `${language}-stop.png`));
            assert.equal(await stop.count(), 1);
            await page.locator("#composer").fill(draft);
          } else {
            await failRefresh(page, say, id);
            const steps = page.locator("[data-part=run] > button");
            assert.equal(await steps.getAttribute("aria-expanded"), "true");
          }
          assert.equal(await stop.count(), 1);
          await stop.click();
          await shown(browserBar(page).getByText(say("browser.personDriving")), {
            timeout: STEP_MS,
          });
          if (!open) await attachmentShot(page, join(shots, `${language}-ended.png`));
          assert.equal(await stop.count(), 0);
          assert.equal(
            await page.getByRole("button", { name: say("composer.send") }).isDisabled(),
            true,
          );
          if (!open) {
            const fold = page.locator("[data-part=run] > button");
            await shown(fold);
            assert.ok((await fold.innerText()).includes(say("workspace.activity")));
            assert.ok(
              !(await fold.innerText()).includes(say("feed.working", { duration: "" }).trim()),
            );
          }
          unblock();
          await page.getByRole("button", { name: say("workspace.reload") }).click();
          await shown(stopNote(page, say));
          await untilEnded(page, "ended: byPerson");
          if (open) assert.equal(await page.locator("#composer").inputValue(), draft);
        } finally {
          await app.close();
        }
      },
    );
  }

  void test(
    `an agent reading the job stays visible after a failed open in ${language}`,
    LIMIT,
    async () => {
      const lands = join(freshFolder(`reading-cue-${language}`), "stop");
      const heldRead = { ...reading, stopsWhen: lands };
      const app = await appWith(`reading-${language}`, language, [heldRead], "dark");
      const { page } = app;
      try {
        await send(page, say, link);
        // Recording the job triggers another read that can dismiss Reload before the click.
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        const bar = browserBar(page);
        const mark = bar.getByText(say("browser.agentReading"));
        await shown(mark, { timeout: STEP_MS });
        const id = shownId(page);
        const unblock = blockAttachments(app.userData, id);
        await reopen(page, say, id);
        await shown(mark);
        assert.equal(
          await bar.getByRole("button", { name: say("browser.takeControl") }).count(),
          0,
        );
        assert.equal(
          await bar.getByRole("button", { name: say("browser.saveJob") }).isDisabled(),
          true,
        );
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await stop.click();
        await shown(page.getByTitle(say("composer.stopping"), { exact: true }));
        unblock();
        await page.getByRole("button", { name: say("workspace.reload") }).click();
        await shown(page.getByRole("heading", { name: JOB.role }));
        await shown(stop);
        await shown(mark);
        assert.equal(await stop.isDisabled(), true);
        writeFileSync(lands, "");
        await shown(stopNote(page, say));
      } finally {
        writeFileSync(lands, "");
        await app.close();
      }
    },
  );

  void test(
    `Take control stays available when a filling application cannot reopen in ${language}`,
    LIMIT,
    async () => {
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      const app = await appWith(`control-${language}`, language, turnsIn(language, form, [fill]));
      const { page } = app;
      try {
        await toFill(page, say, form);
        const id = shownId(page);
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take, { timeout: STEP_MS });
        const unblock = blockAttachments(app.userData, id);
        await reopen(page, say, id);
        await attachmentShot(page, join(shots, `${language}-control.png`));
        assert.equal(await bar.getByText(say("browser.personDriving")).count(), 0);
        await shown(bar.getByText(say("browser.agentDriving")));
        await shown(take);
        assert.equal(
          await bar.getByRole("button", { name: say("browser.saveJob") }).isDisabled(),
          true,
        );
        await take.click();
        await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
        assert.equal(await take.count(), 0);
        await shown(page.getByText(say("workspace.readFailed"), { exact: true }));
        unblock();
        await page.getByRole("button", { name: say("workspace.reload") }).click();
        await untilEnded(page, "ended: tookControl");
        await refreshAfterTake(page, say, app.userData, language);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );

  for (const action of ["drop", "paste", "paperclip"]) {
    void test(
      `the message box explains a failed open on ${action} in ${language}`,
      LIMIT,
      async () => {
        const app = await appWith(`unopened-${action}-${language}`, language, turns);
        const { page } = app;
        try {
          const unblock = await blockRead(page, say, app.userData);
          const id = shownId(page);
          const file = png("availability.png", await drawnPng(page, "Availability"));
          await reopen(page, say, id);
          assert.equal(await page.locator("[data-part=attach-refused]").textContent(), "");
          if (action === "drop") await drop(page, file);
          else if (action === "paste") assert.equal(await paste(page, file), true);
          else await page.getByRole("button", { name: say("composer.attach") }).click();
          await refusal(page, say("composer.refused.unopened"));
          if (action === "drop") await attachmentShot(page, join(shots, `${language}-open.png`));
          assert.deepEqual(await held(page, say), []);
          await recover(page, say, unblock);
          assert.deepEqual(await held(page, say), []);
        } finally {
          await app.close();
        }
      },
    );
  }

  for (const when of ["before", "during"]) {
    void test(
      `a refusal ${when} a failed open stays with that attempt in ${language}`,
      LIMIT,
      async () => {
        const app = await appWith(`refusal-${when}-${language}`, language, turns);
        const { page } = app;
        try {
          await importCvs(page);
          await send(page, say, link);
          await siteCard(page, say, form);
          const id = shownId(page);
          const attach = page.getByRole("button", { name: say("composer.attach") });
          const notice = page.locator("[data-part=attach-refused]");
          if (when === "before") {
            await attach.click();
            await refusal(page, say("composer.refused.early"));
          }
          const unblock = blockAttachments(app.userData, id);
          await reopen(page, say, id);
          assert.equal(await notice.textContent(), "");
          if (when === "during") {
            await attach.click();
            await refusal(page, say("composer.refused.unopened"));
          }
          unblock();
          await page.getByRole("button", { name: say("workspace.reload") }).click();
          await siteCard(page, say, form);
          assert.equal(await notice.textContent(), "");
          await attach.click();
          await refusal(page, say("composer.refused.early"));
        } finally {
          await app.close();
        }
      },
    );
  }

  void test(
    `a failed refresh after Settings keeps the feed and offers retry in ${language}`,
    LIMIT,
    async () => {
      const app = await appWith(`refresh-${language}`, language, turns);
      const { page } = app;
      try {
        const unblock = await blockRead(page, say, app.userData);
        const dark = await darkOption(page, say);
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await dark.click();
        await failed;
        await shown(dark.and(page.locator("[aria-checked=true]")));
        await closeSettings(page, say);
        await fitCard(page, say);
        await attachmentShot(page, join(shots, `${language}-refresh.png`));
        assert.equal(
          await page.getByRole("button", { name: say("composer.send") }).getAttribute("title"),
          say("composer.off.unavailable"),
        );
        await shown(page.getByText(say("workspace.refreshFailed"), { exact: true }));
        await recover(page, say, unblock);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `a successful Settings refresh never announces an earlier read failure in ${language}`,
    LIMIT,
    async () => {
      const app = await appWith(`prior-${language}`, language, turns);
      const { page } = app;
      try {
        const unblock = await blockRead(page, say, app.userData);
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await page.evaluate(
          (application) => window.applycalm.setPinned({ application, pinned: true }),
          shownId(page),
        );
        await failed;
        unblock();
        const dark = await darkOption(page, say);
        // An alert can disappear before Settings closes.
        const header = page.locator("[data-part=agent] header").first();
        await header.evaluate((node) => {
          new MutationObserver(() => {
            if (node.querySelector("[role=alert]")) node.setAttribute("data-announced", "");
          }).observe(node, { childList: true, subtree: true });
        });
        await dark.click();
        await shown(dark.and(page.locator("[aria-checked=true]")));
        await closeSettings(page, say);
        await shown(page.locator("[data-part=agent-picker]"));
        assert.equal(await header.getAttribute("data-announced"), null);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
