import assert from "node:assert/strict";
import { chmodSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import { MODELS_LATER, PLAIN_MODEL } from "../../src/renderer/preview/data/picker.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/picker-retry");
mkdirSync(shots, { recursive: true });
const pi = "openai/sample";
const direct = "mistral/example";
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));

/** A home whose Codex is signed in and cannot give its models. */
function homeWithoutModels(home: string): string {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "no-models"), "");
  return home;
}

async function saveFavorites(page: Page) {
  await page.evaluate(
    ([first, second]) => {
      localStorage.setItem(
        "applycalm.model.favorites",
        JSON.stringify([
          { source: "pi", model: first },
          { source: "openCode", model: second },
        ]),
      );
    },
    [pi, direct],
  );
}

async function checkSmallWindow(menu: Locator, language: "en" | "ar") {
  const page = menu.page();
  const name = messagesOf(language)("settings.providers.openCode.retry");
  const retry = menu.getByRole("button", { name });
  assert.equal(await retry.count(), 1);
  await setPageSize(page, { width: 960, height: 640 });
  await shown(retry);
  const draft = await page
    .getByRole("textbox", { name: messagesOf(language)("composer.label") })
    .inputValue();
  await attachmentShot(page, join(shots, language + (draft ? "-full.png" : "-small.png")));
  const row = await menu
    .getByRole("option")
    .first()
    .evaluate((node) => node.clientHeight);
  assert.ok(row > 0);
  assert.ok(
    await menu.getByRole("listbox").evaluate((node, height) => node.clientHeight >= height, row),
  );
  return retry;
}

void test("a retry leaves other accounts' favourites visible", LIMIT, async () => {
  const app = await startApp(freshFolder("retry-codex"), { language: "en", appearance: "light" });
  const { page } = app;
  const say = messagesOf("en");
  try {
    await page.evaluate(
      (saved) => localStorage.setItem("applycalm.model.favorites", JSON.stringify(saved)),
      ACCOUNTS.map(({ id }) => ({ source: id, model: "gpt-6.2-lumen" })),
    );
    await openScreen(page, "workspace/kestrel/agentLater");
    await page.locator("[data-part=agent-picker]").click();
    const picker = page.locator("[data-part=agent-popup]");
    await shown(picker.getByText(say("composer.checkingModels")));
    await page.evaluate(
      (name) => dispatchEvent(new CustomEvent(name, { detail: "failed" })),
      MODELS_LATER,
    );
    const working = picker.getByRole("option", { name: PLAIN_MODEL });
    await shown(working);
    await picker.getByRole("button", { name: say("settings.providers.openCode.retry") }).click();
    await shown(picker.getByText(say("composer.checkingModels")));
    assert.equal(await working.count(), 1);
    assert.equal(await working.locator("kbd").count(), 0);
    await page.evaluate((name) => dispatchEvent(new Event(name)), MODELS_LATER);
    await shown(working.nth(1));
  } finally {
    await app.close();
  }
});

void test("a folder warning keeps retry available for another account", LIMIT, async () => {
  const home = realpathSync(freshFolder("changed-home"));
  const [first, second] = ACCOUNTS;
  assert.ok(first && second);
  const data = freshFolder("mixed-accounts");
  homeWithoutModels(home);
  const work = homeWithoutModels(join(data, "codex-accounts", second.id, "home"));
  const app = await startApp(
    data,
    {
      language: "en",
      appearance: "light",
      codexPath,
      codexAccounts: [
        { ...first, home },
        { id: second.id, name: second.name },
      ],
    },
    { CODEX_HOME: homeWithoutModels(freshFolder("mixed-default")) },
  );
  const { page } = app;
  const say = messagesOf("en");
  try {
    chmodSync(home, 0o777);
    await page.evaluate(
      (ids) =>
        localStorage.setItem(
          "applycalm.model.favorites",
          JSON.stringify(ids.map((source) => ({ source, model: "plain" }))),
        ),
      [first.id, second.id],
    );
    await send(page, say, "https://sample.example/jobs/7");
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    const warning = menu.getByText(say("composer.homeChanged"));
    await shown(warning);
    await shown(menu.getByText(say("composer.modelsFailed")));
    const retry = menu.getByRole("button", { name: say("settings.providers.openCode.retry") });
    assert.equal(await retry.count(), 1);
    chmodSync(home, 0o700);
    renameSync(join(work, "no-models"), join(work, "plain-model"));
    await retry.click();
    // Retry reads the second account anew, and only Settings takes the first one's changed folder.
    const read = menu.locator("[role=option]:not([aria-disabled=true])");
    await shown(read.filter({ hasText: "Plain" }).filter({ hasText: second.name }));
    assert.equal(await menu.getByText(say("composer.modelsFailed")).count(), 0);
    assert.equal(await warning.count(), 1);
  } finally {
    chmodSync(home, 0o700);
    await app.close();
  }
});

void test("holding Enter on Retry cannot switch to OpenCode", LIMIT, async () => {
  const folder = freshFolder("retry-held");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "mistral"), "");
  const app = await startApp(
    folder,
    { language: "en", appearance: "dark", piInPicker: true, directInPicker: true },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  const say = messagesOf("en");
  try {
    await saveFavorites(page);
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(
      menu.locator("[role=option]:not([aria-disabled=true])").filter({ hasText: direct }),
    );
    const search = menu.getByRole("combobox");
    await search.fill(direct);
    await shown(menu.locator("[data-highlighted]").filter({ hasText: direct }));
    // No Codex is on this computer, so the way to install it comes before Retry.
    const install = say("run.fix.install", { name: say("settings.providers.names.codex") });
    const link = menu.getByRole("link", { name: install });
    await shown(link);
    await search.press("Tab");
    assert.ok(await link.evaluate((node) => document.activeElement === node));
    await page.keyboard.press("Tab");
    const retry = menu.getByRole("button", { name: say("settings.providers.openCode.retry") });
    assert.ok(await retry.evaluate((node) => document.activeElement === node));
    await page.keyboard.down("Enter");
    await shown(menu.locator("[role=combobox]:focus"));
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await shown(menu.getByText(say("settings.providers.pi.failed")));
    const agent = await page.evaluate(
      async (id) => (await window.applycalm.getJob(id)).agent,
      shownId(page),
    );
    assert.equal(agent.model, null);
    await search.press("Enter");
    await shown(trigger.filter({ hasText: direct }));
  } finally {
    await app.close();
  }
});

void test("Retry fits beside Pi reasoning in ar", LIMIT, async () => {
  const folder = freshFolder("retry-effort-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(
    folder,
    { language: "ar", appearance: "dark", piModel: pi, directInPicker: true },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  const say = messagesOf("ar");
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await saveFavorites(page);
    await send(page, say, "https://sample.example/jobs/7");
    await page.getByRole("textbox", { name: say("composer.label") }).fill("sample\n".repeat(30));
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(
      menu.getByRole("radio", { name: say("settings.providers.effort.low"), exact: true }),
    );
    const retry = menu.getByRole("button", { name: say("settings.providers.openCode.retry") });
    await shown(retry);
    await attachmentShot(page, join(shots, "ar-effort.png"));
    assert.ok(await retry.evaluate((node) => node.scrollHeight <= node.clientHeight));
    const warning = menu.getByText(say("settings.providers.openCode.failed"));
    assert.ok(
      await warning.evaluate((node) => {
        const panel = node.parentElement;
        return panel && panel.scrollHeight <= panel.clientHeight;
      }),
    );
    assert.ok(await menu.getByRole("listbox").evaluate((node) => node.clientHeight > 0));
  } finally {
    await app.close();
  }
});

void test("a full draft leaves room for saved models during retry in ar", LIMIT, async () => {
  const folder = freshFolder("full-draft-ar");
  const app = await startApp(
    folder,
    { language: "ar", appearance: "dark", piInPicker: true, directInPicker: true, codexPath },
    { OPENAI_API_KEY: "synthetic", CODEX_HOME: homeWithoutModels(freshFolder("full-draft-home")) },
  );
  const { page } = app;
  const say = messagesOf("ar");
  try {
    await page.evaluate(() =>
      localStorage.setItem(
        "applycalm.model.favorites",
        JSON.stringify([
          { source: "pi", model: "openai/sample" },
          { source: "pi", model: "anthropic/sample" },
          { source: "openCode", model: "mistral/example" },
          { source: "openCode", model: "anthropic/example" },
          { source: "codex", model: "plain" },
        ]),
      ),
    );
    await send(page, say, "https://sample.example/jobs/7");
    await page.getByRole("textbox", { name: say("composer.label") }).fill("sample\n".repeat(30));
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(menu.getByText(say("settings.providers.pi.failed")));
    await shown(menu.getByText(say("settings.providers.openCode.failed")));
    await shown(menu.getByText(say("composer.modelsFailed")));
    const retry = await checkSmallWindow(menu, "ar");
    writeFileSync(plantPi(join(providerRootOf(folder), "bin")) + ".ts.stall", "");
    await retry.click();
    await shown(menu.getByText(say("composer.checkingModels")));
    const saved = menu.getByRole("option").filter({ hasText: pi });
    assert.equal(await saved.count(), 1);
    assert.equal(await saved.isDisabled(), true);
  } finally {
    await app.close();
  }
});

void test("retrying failed providers keeps Favorites open in ar", LIMIT, async () => {
  const folder = freshFolder("picker-retry-ar");
  const bin = join(providerRootOf(folder), "bin");
  const say = messagesOf("ar");
  const app = await startApp(
    folder,
    {
      language: "ar",
      appearance: "light",
      piInPicker: true,
      directInPicker: true,
    },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  try {
    await saveFavorites(page);
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const menu = page.locator("[data-part=agent-popup]");
    const failedPi = menu.getByText(say("settings.providers.pi.failed"));
    const failedDirect = menu.getByText(say("settings.providers.openCode.failed"));
    await shown(failedPi);
    await shown(failedDirect);
    await attachmentShot(page, join(shots, "ar-failed.png"));
    const savedPi = menu.getByRole("option").filter({ hasText: pi });
    assert.equal(await savedPi.count(), 1);
    assert.equal(await savedPi.isDisabled(), true);
    assert.equal(await savedPi.locator("kbd").count(), 0);
    const retry = await checkSmallWindow(menu, "ar");
    plantPi(bin);
    plantOpenCode(bin);
    writeFileSync(join(bin, "mistral"), "");
    await menu.getByRole("combobox").press("Tab");
    assert.equal(await retry.evaluate((node) => document.activeElement === node), true);
    await page.keyboard.press("Enter");
    const enabled = menu.locator("[role=option]:not([aria-disabled=true])");
    await shown(enabled.filter({ hasText: pi }));
    await shown(enabled.filter({ hasText: direct }));
    await shown(
      menu.getByRole("button", { name: say("composer.favorites"), exact: true, pressed: true }),
    );
    await shown(menu.locator("[role=combobox]:focus"));
    assert.equal(await retry.or(failedPi).or(failedDirect).count(), 0);
    const agent = await page.evaluate(
      async (id) => (await window.applycalm.getJob(id)).agent,
      shownId(page),
    );
    assert.equal(agent.model, null);
    await setPageSize(page, { width: 1280, height: 768 });
    await shown(enabled.filter({ hasText: pi }));
    await attachmentShot(page, join(shots, "ar-recovered.png"));
    await enabled.filter({ hasText: pi }).click();
    await shown(trigger.filter({ hasText: pi }));
  } finally {
    await app.close();
  }
});

void test(
  "a failed Pi retry keeps the search and leaves a working OpenCode alone",
  LIMIT,
  async () => {
    const folder = freshFolder("pi-retry-only");
    const bin = join(providerRootOf(folder), "bin");
    plantOpenCode(bin);
    writeFileSync(join(bin, "mistral"), "");
    const app = await startApp(
      folder,
      { language: "en", appearance: "dark", piInPicker: true, directInPicker: true },
      { OPENAI_API_KEY: "synthetic" },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await saveFavorites(page);
      await send(page, say, "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      const menu = page.locator("[data-part=agent-popup]");
      await shown(
        menu.locator("[role=option]:not([aria-disabled=true])").filter({ hasText: direct }),
      );
      const search = menu.getByRole("combobox");
      await search.fill("sample");
      const failed = menu.getByText(say("settings.providers.pi.failed"));
      await shown(failed);
      const retry = menu.getByRole("button", { name: say("settings.providers.openCode.retry") });
      assert.equal(await retry.count(), 1);
      writeFileSync(join(bin, "hold-auth"), "");
      const previous = await failed.elementHandle();
      await retry.click();
      await shown(failed);
      assert.equal(await previous.evaluate((node) => node.isConnected), false);
      await previous.dispose();
      plantPi(bin);
      await retry.click();
      await shown(menu.locator("[role=option]:not([aria-disabled=true])").filter({ hasText: pi }));
      assert.equal(await search.inputValue(), "sample");
      assert.equal(await failed.count(), 0);
      await search.fill("");
      assert.equal(await menu.getByRole("option").filter({ hasText: direct }).isEnabled(), true);
    } finally {
      await app.close();
    }
  },
);
