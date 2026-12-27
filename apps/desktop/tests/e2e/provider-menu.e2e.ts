// A provider the person takes out of the agent menu, on stand-ins that call no AI.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { runsRow } from "./agent-menu.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { detailOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-menu");
mkdirSync(shots, { recursive: true });

/** The names of the providers in the open agent menu, in their order. */
const offered = (page: Page) =>
  page
    .locator("[data-part=agent-providers] button[aria-label]")
    .evaluateAll((all) => all.map((button) => button.getAttribute("aria-label")));

void test("a provider taken out of the menu leaves it in ar", LIMIT, async () => {
  const folder = freshFolder("provider-menu-ar");
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "grok");
  const say = messagesOf("ar");
  const app = await startApp(folder, {
    language: "ar",
    appearance: "dark",
    cliModel: "claude/opus",
  });
  const { page } = app;
  const row = detailOf(page).locator("[data-part=keep-provider]");
  const remove = { name: say("settings.providers.unkeep"), exact: true };
  const add = { name: say("settings.providers.keep"), exact: true };
  const missing = { name: say("settings.providers.runsMissing"), exact: true };
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await send(page, say, "https://sample.example/jobs/7");
    const id = shownId(page);
    for (const provider of ["codex", "claude", "grok"]) {
      await page.goto(`applycalm://app/index.html#settings/${provider}`);
      await row.getByRole("button", remove).click();
      await shown(row, { state: "hidden" });
      // The row on applications puts it back, for the usual agent too. This computer has no Codex
      // signed in, so its row leads to that first.
      await shown(runsRow(page).getByRole("button", provider === "codex" ? missing : add));
    }
    await attachmentShot(page, join(shots, "ar-removed.png"));
    // A Codex model the person starred before they took Codex off the menu.
    await page.evaluate(() => {
      const starred = [{ source: "codex", model: "sample-model" }];
      localStorage.setItem("applycalm.model.favorites", JSON.stringify(starred));
    });
    await page.goto(`applycalm://app/index.html#workspace/${id}`);
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const popup = page.locator("[data-part=agent-popup]");
    // Claude Code runs this application, so it stays where the person can see and change it.
    await shown(popup.getByRole("option").filter({ hasText: "Opus" }));
    const names = await offered(page);
    assert.ok(names.includes("Claude Code"));
    assert.ok(!names.includes("Grok Build"));
    assert.ok(!names.includes(say("composer.ownCodex")));
    await attachmentShot(page, join(shots, "ar-menu.png"));
    await popup.getByRole("button", { name: say("composer.favorites"), exact: true }).click();
    await shown(popup.getByText(say("composer.noFavorites")));
    assert.equal(await popup.getByText(say("composer.missingFavorites")).count(), 0);
    await page.keyboard.press("Escape");
    await page.goto("applycalm://app/index.html#settings/grok");
    await runsRow(page).getByRole("button", add).click();
    await shown(row.getByRole("button", remove));
    await page.goto(`applycalm://app/index.html#workspace/${id}`);
    await trigger.click();
    await shown(popup.getByRole("button", { name: "Grok Build", exact: true }));
  } finally {
    await app.close();
  }
});
