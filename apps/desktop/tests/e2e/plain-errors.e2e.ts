// The words and buttons of a run or an import that could not go on, for a person who can't debug:
// each says what happened and what to do, and its button does it. Install opens the row that
// installs, Open Codex in Settings the page with Add account, and Choose another agent the menu by
// the message box, where a pick goes on. An import's button opens another agent in Settings. It keeps pictures in apps/desktop/dist/e2e/plain-errors.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts plain-errors
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/plain-errors");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
// The app looks for Codex itself, and the test's computer has none.
const NO_CODEX = { APPLYCALM_FAKE_HARNESS: "" } as const;
const LINK = "https://sample.example/jobs/7";
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

const fixes = (page: Page) => page.locator("[data-part=run-fixes]");
const detail = (page: Page) => page.locator("[data-part=provider-detail]");
/** The provider whose settings are open beside the list. */
const openRow = (page: Page) => page.locator("[data-part=providers] a[aria-current=true]");
const picker = (page: Page) => page.locator("[data-part=agent-picker]");

/** Closes Settings, which stands over the page the link was on. */
async function backFromSettings(page: Page, say: Say): Promise<void> {
  await page.keyboard.press("Escape");
  await shown(detail(page), { state: "detached", timeout: STEP_MS });
  await shown(picker(page), { timeout: STEP_MS });
  await shown(page.getByText(say("run.ended.codexMissing")), { timeout: STEP_MS });
}

for (const [language, appearance] of LOOKS) {
  const name = `${language}-${appearance}`;
  void test(
    `a run with no Codex installs it or takes another agent, in ${language} and ${appearance}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`plain-run-${name}`);
      const bin = join(providerRootOf(folder), "bin");
      mkdirSync(bin, { recursive: true });
      plantCli(bin, "claude");
      const app = await startApp(folder, { language, appearance }, NO_CODEX);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, LINK);
        await shown(page.getByText(say("run.ended.codexMissing")), { timeout: STEP_MS });
        await shown(page.getByRole("button", { name: say("run.tryAgain") }));
        await attachmentShot(page, join(shots, `${name}-run.png`));

        const install = { name: say("run.fix.install", { name: "Codex" }), exact: true };
        await fixes(page).getByRole("link", install).click();
        const status = detail(page).locator("[data-part=status]");
        const button = { name: say("settings.providers.install"), exact: true };
        await shown(status.getByRole("button", button), { timeout: STEP_MS });
        await backFromSettings(page, say);

        await fixes(page)
          .getByRole("button", { name: say("run.fix.agent"), exact: true })
          .click();
        const menu = page.locator("[data-part=agent-popup]");
        await menu.getByRole("option").filter({ hasText: "Opus" }).click();
        await shown(picker(page).filter({ hasText: "Claude Code" }), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "an import whose Codex folder is gone opens the page with Add account, in ar and dark",
  LIMIT,
  async () => {
    const home = join(freshFolder("plain-import-home-ar-dark"), "codex");
    const app = await startApp(
      freshFolder("plain-import-ar-dark"),
      { language: "ar", appearance: "dark" },
      { CODEX_HOME: home },
    );
    const { page } = app;
    const say = messagesOf("ar");
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#cv/import");
      await dropFile(page, "lina.pdf");
      await page.getByRole("button", { name: say("import.find") }).click();
      await shown(page.getByText(say("import.refused.folderUnusable")), { timeout: STEP_MS });
      await attachmentShot(page, join(shots, "ar-dark-import.png"));
      // This computer has no other agent, so the list stands with none opened.
      const all = { name: say("run.fix.all"), exact: true };
      await fixes(page).getByRole("link", all).click();
      await shown(detail(page).getByText(say("settings.providers.noneOpen")), {
        timeout: STEP_MS,
      });
      assert.equal(await openRow(page).count(), 0);
      await attachmentShot(page, join(shots, "ar-dark-list.png"));
      await page.keyboard.press("Escape");
      await shown(detail(page), { state: "detached", timeout: STEP_MS });
      const open = { name: say("run.fix.open", { name: "Codex" }), exact: true };
      await fixes(page).getByRole("link", open).click();
      const add = { name: say("settings.providers.addAccount"), exact: true };
      await shown(detail(page).getByRole("button", add), { timeout: STEP_MS });
      await attachmentShot(page, join(shots, "ar-dark-settings.png"));
    } finally {
      await app.close();
    }
  },
);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `an import Codex could not run opens an agent that is ready, in ${language} and ${appearance}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`plain-other-${language}-${appearance}`);
      const bin = join(providerRootOf(folder), "bin");
      mkdirSync(bin, { recursive: true });
      plantCli(bin, "claude");
      const app = await startApp(folder, { language, appearance }, NO_CODEX);
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.goto("applycalm://app/index.html#cv/import");
        await dropFile(page, "lina.pdf");
        await page.getByRole("button", { name: say("import.find") }).click();
        await shown(page.getByText(say("import.refused.codexMissing")), { timeout: STEP_MS });
        // The card has the way to try again itself: it goes as the files are read anew.
        const refused = page.getByText(say("import.refused.codexMissing"));
        await refused.evaluate((words) => {
          words.setAttribute("data-old", "");
        });
        await page.getByRole("button", { name: say("import.findAgain"), exact: true }).click();
        await shown(refused.and(page.locator(":not([data-old])")), { timeout: STEP_MS });
        await shown(page.getByText("lina.pdf"));
        const all = { name: say("run.fix.all"), exact: true };
        await fixes(page).getByRole("link", all).click();
        const title = { name: say("settings.providers.names.claude"), exact: true };
        await shown(detail(page).getByRole("heading", title), { timeout: STEP_MS });
        await shown(openRow(page).and(page.locator('[href$="settings/claude"]')));
        const use = { name: say("settings.providers.useForApplications"), exact: true };
        await shown(detail(page).getByRole("button", use), { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}-${appearance}-other.png`));
        // Close goes back to the import in one step.
        await page.keyboard.press("Escape");
        await shown(page.getByText(say("import.refused.codexMissing")), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

void test(
  "an agent that can't search offers another one where Try again is off, in en and light",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("plain-link-en-light"), {
      language: "en",
      appearance: "light",
      piModel: "openai/sample",
    });
    const { page } = app;
    const say = messagesOf("en");
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      const result = await page.evaluate(() =>
        window.applycalm.startJob("Sample Shop support", {
          provider: "pi",
          model: "openai/sample",
        }),
      );
      assert.ok(result.kind === "started");
      await page.goto(`applycalm://app/index.html#workspace/${result.application}`);
      await shown(page.getByText(say("settings.providers.pi.link")), { timeout: STEP_MS });
      assert.equal(await page.getByText(say("settings.providers.pi.link")).count(), 1);
      await shown(picker(page).filter({ hasText: "openai/sample" }));
      assert.equal(await page.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
      await fixes(page)
        .getByRole("button", { name: say("run.fix.agent"), exact: true })
        .click();
      await shown(page.locator("[data-part=agent-popup]"), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

for (const [language, appearance] of LOOKS)
  void test(
    `an error of the app's own says what to do and opens the page with Copy diagnostics, in ${language} and ${appearance}`,
    LIMIT,
    async () => {
      const app = await startApp(
        freshFolder(`plain-notice-${language}-${appearance}`),
        { language, appearance },
        { APPLYCALM_FAIL: "moves" },
      );
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.goto("applycalm://app/index.html#applications");
        const notice = page.locator("[data-part=error-notice]");
        await shown(notice.getByText(say("errors.next")), { timeout: STEP_MS });
        await attachmentShot(page, join(shots, `${language}-${appearance}-notice.png`));
        await notice.getByRole("link", { name: say("errors.openData"), exact: true }).click();
        const copy = { name: say("settings.data.copyDiagnostics"), exact: true };
        await shown(page.getByRole("button", copy), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
