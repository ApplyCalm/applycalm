import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright-core";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/key-dialog", import.meta.url));
mkdirSync(shots, { recursive: true });

async function setup(page: Page, say: Say) {
  await openScreen(page, "settings/codex/accounts");
  const add = page.getByRole("button", { name: say("settings.providers.addAccount"), exact: true });
  await shown(add);
  await add.click();
  const dialog = page.getByRole("dialog", { name: say("settings.providers.addAccountTitle") });
  await dialog.getByLabel(say("settings.providers.accountNameLabel")).fill(ACCOUNTS[1]?.name ?? "");
  await dialog.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
  const step = page.getByRole("dialog", { name: ACCOUNTS[1]?.name ?? "" });
  await shown(step.getByRole("button", { name: say("settings.providers.signIn"), exact: true }));
  return step;
}

async function chooseKey(page: Page, step: Locator, say: Say, label: string) {
  const method = step.locator("[data-part=codex-sign-in-method]");
  await method.click();
  const option = page.getByRole("option", { name: say("settings.providers.methodApiKey") });
  await shown(option);
  await page.screenshot({ path: join(shots, `${label}-menu.png`) });
  // Pointer hit tests ignore the inert dialog even when it paints over the menu.
  const above = await option.evaluate((item) => {
    const menu = item.closest("[data-part=picker]")?.parentElement;
    const dialog = document.querySelector("[role=dialog]:not([data-page-window])");
    if (!menu || !dialog) throw new Error("Expected a picker over Add account");
    return Number(getComputedStyle(menu).zIndex) > Number(getComputedStyle(dialog).zIndex);
  });
  assert.ok(above, "The dialog paints over the sign-in methods");
  assert.ok(
    await option.evaluate((item) => {
      const box = item.getBoundingClientRect();
      return item.contains(
        document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
      );
    }),
    "The dialog covers the API key option",
  );
  await page.keyboard.press("Escape");
  await shown(option, { state: "hidden" });
  await shown(method);
  assert.ok(await method.evaluate((button) => document.activeElement === button));
  await method.click();
  await option.click();
  await step.getByRole("button", { name: say("settings.providers.signIn"), exact: true }).click();
  const field = step.getByLabel(say("settings.providers.apiKeyLabel"));
  // The person types at once, and nothing takes the keyboard from the field.
  await shown(field.and(page.locator(":focus")));
  await page.keyboard.type("made-up-key-0001");
  assert.equal(await field.inputValue(), "made-up-key-0001");
  assert.equal(await field.getAttribute("type"), "password");
  await page.screenshot({ path: join(shots, `${label}-field.png`) });
  await step.getByRole("button", { name: say("settings.providers.cancelSignIn") }).click();
  await shown(field, { state: "hidden" });
  await step.getByRole("button", { name: say("settings.providers.finishLater") }).click();
  await shown(step, { state: "hidden" });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Add account lets the person pick a key above the dialog`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`key-dialog-${language}`), {
        language,
        appearance: "light",
      });
      try {
        for (const size of [
          { width: 1280, height: 800 },
          { width: 960, height: 640 },
        ]) {
          await setPageSize(app.page, size);
          const step = await setup(app.page, say);
          await chooseKey(app.page, step, say, `${language}-${size.width}`);
        }
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, Check again closes key entry even after an external sign-in`,
    LIMIT,
    async () => {
      const folder = freshFolder(`key-refresh-${language}`);
      const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
      const home = join(folder, "codex-accounts", id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      const say = messagesOf(language);
      const app = await startApp(folder, {
        language,
        appearance: "dark",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work" }],
      });
      try {
        const { page } = app;
        await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
        const status = page.locator("[data-part=provider-detail] [data-part=status]");
        const method = status.locator("[data-part=codex-sign-in-method]");
        await shown(method);
        await method.click();
        await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
        await status
          .getByRole("button", { name: say("settings.providers.signIn"), exact: true })
          .click();
        const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
        await shown(field);
        await field.fill("made-up-key-0001");
        writeFileSync(join(home, "test-login"), "chatgpt");
        await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
        await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
        assert.equal(await field.count(), 0);
        await shown(status.getByRole("button", { name: say("settings.providers.changeAccount") }));
        await status.screenshot({ path: join(shots, `${language}-refresh.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a failed check after Connect leaves the other account free to confirm API billing",
  LIMIT,
  async () => {
    const { app, home, status, say } = await sharedHome("key-check", false);
    try {
      writeFileSync(join(home, "lose-reply"), "");
      writeFileSync(join(home, "hold-later"), "");
      const { page } = app;
      await page.goto(`applycalm://app/index.html#settings/codex/${work}`);
      const side = page.locator(`a[href$="settings/codex/${sideId}"]`);
      await shown(side.getByText(say("settings.providers.status.signedOut")));
      await status.locator("[data-part=codex-sign-in-method]").click();
      await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
      await status
        .getByRole("button", { name: say("settings.providers.signIn"), exact: true })
        .click();
      const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
      await field.fill("made-up-key-0001");
      await field.press("Enter");
      await shown(status.getByText(say("settings.providers.signInFailed")));
      assert.equal(
        await status
          .getByRole("alert")
          .filter({ hasText: /API rates/u })
          .count(),
        1,
      );
      await status.screenshot({ path: join(shots, "unconfirmed.png") });
      unlinkSync(join(home, "before-read"));
      await side.click();
      await shown(page.getByRole("heading", { name: "Codex · Side", exact: true }));
      await shown(status.getByText(say("settings.providers.checking")), { state: "hidden" });
      assert.equal(
        await status.getByText(say("settings.providers.state.codexReadyApiKey")).count(),
        1,
      );
      await page.locator(`a[href$="settings/codex/${work}"]`).click();
      await shown(status.getByText(say("settings.providers.state.codexReadyApiKey")));
      assert.equal(await status.getByText(say("settings.providers.keyUnconfirmed")).count(), 1);
    } finally {
      await app.close();
    }
  },
);

const work = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
async function workPage(name: string, language: "en" | "ar") {
  const home = realpathSync(freshFolder(`${name}-home`));
  chmodSync(home, 0o700);
  const app = await startApp(freshFolder(name), {
    language,
    appearance: "light",
    codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
    codexAccounts: [{ id: work, name: "Work", home }],
  });
  const status = app.page.locator("[data-part=provider-detail] [data-part=status]");
  return { home, app, status, say: messagesOf(language) };
}

async function beginKey(page: Page, status: Locator, say: Say) {
  await status.locator("[data-part=codex-sign-in-method]").click();
  await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
  await status.getByRole("button", { name: say("settings.providers.changeAccount") }).click();
  const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
  await field.fill("made-up-key-0001");
  await field.press("Enter");
  await shown(status.getByRole("button", { name: say("settings.providers.cancelSignIn") }));
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a confirmed ChatGPT account survives a model lookup failure`,
    LIMIT,
    async () => {
      const { home, app, status, say } = await workPage(`chat-models-${language}`, language);
      try {
        writeFileSync(join(home, "test-login"), "chatgpt");
        writeFileSync(join(home, "no-models"), "");
        await app.page.goto(`applycalm://app/index.html#settings/codex/${work}`);
        await shown(status.getByText(say("settings.providers.checking")), { state: "hidden" });
        const overview = await app.page.evaluate(
          (id) => window.applycalm.getCodexOverview(id),
          work,
        );
        assert.equal(overview.state, "error");
        assert.equal(overview.accountKind, "chatgpt");
        assert.equal(overview.signedIn, true);
        await shown(status.getByRole("button", { name: say("settings.providers.changeAccount") }));
        await shown(status.getByText(say("settings.providers.state.codexChatModelsFailed")));
        await status.screenshot({ path: join(shots, `${language}-chat-models.png`) });
        await status.locator("[data-part=codex-sign-in-method]").click();
        await app.page
          .getByRole("option", { name: say("settings.providers.methodApiKey") })
          .click();
        await status.getByRole("button", { name: say("settings.providers.changeAccount") }).click();
        const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
        await field.fill("made-up-refused-key");
        await field.press("Enter");
        await shown(status.getByRole("button", { name: say("settings.providers.changeAccount") }));
        assert.equal(await status.getByText(say("settings.providers.signInFailed")).count(), 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a later ChatGPT sign-in removes the old API billing warning", LIMIT, async () => {
  const { home, app, status, say } = await workPage("key-warning", "en");
  try {
    const { page } = app;
    const marker = join(home, "test-login");
    writeFileSync(marker, "chatgpt");
    writeFileSync(join(home, "hold-reply"), "");
    await page.goto(`applycalm://app/index.html#settings/codex/${work}`);
    await beginKey(page, status, say);
    const deadline = Date.now() + STEP_MS;
    while (
      (await page.evaluate((id) => window.applycalm.getCodexOverview(id), work)).accountKind !==
      "apiKey"
    ) {
      if (Date.now() > deadline) throw new Error("The stand-in did not save the key");
    }
    await status.getByRole("button", { name: say("settings.providers.cancelSignIn") }).click();
    const warning = status.getByText(say("settings.providers.keyUnconfirmed"));
    await shown(warning);
    writeFileSync(marker, "chatgpt");
    await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
    await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
    assert.equal(await warning.count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "Settings reopened before a key is saved shows the new billing method",
  LIMIT,
  async () => {
    const { home, app, status, say } = await workPage("reopen-key", "en");
    const wait = join(home, "before-save");
    try {
      const { page } = app;
      writeFileSync(join(home, "test-login"), "chatgpt");
      writeFileSync(wait, "");
      await page.goto(`applycalm://app/index.html#settings/codex/${work}`);
      await beginKey(page, status, say);
      const deadline = Date.now() + STEP_MS;
      while (!existsSync(join(home, "saving"))) {
        if (Date.now() > deadline) throw new Error("The stand-in did not receive Connect");
        await setImmediate();
      }
      await page.getByRole("button", { name: say("settings.close") }).click();
      await shown(status, { state: "detached" });
      await page.evaluate((id) => {
        location.hash = `settings/codex/${id}`;
      }, work);
      await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
      unlinkSync(wait);
      await shown(status.getByText(say("settings.providers.state.codexReadyApiKey")), {
        timeout: 5000,
      });
      assert.equal(
        await status.getByText(say("settings.providers.state.codexReadyChatGpt")).count(),
        0,
      );
    } finally {
      if (existsSync(wait)) unlinkSync(wait);
      await app.close();
    }
  },
);

const sideId = "codex-33333333-1111-4111-8111-111111111111";
async function sharedHome(name: string, own: boolean) {
  const home = realpathSync(freshFolder(`${name}-home`));
  chmodSync(home, 0o700);
  const accounts = [{ id: work, name: "Work", home }];
  if (!own) accounts.push({ id: sideId, name: "Side", home });
  const app = await startApp(
    freshFolder(name),
    {
      language: "en",
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: accounts,
    },
    own ? { CODEX_HOME: home } : {},
  );
  const status = app.page.locator("[data-part=provider-detail] [data-part=status]");
  return { app, home, status, say: messagesOf("en") };
}

for (const row of ["default", "named"]) {
  void test(
    `the ${row} row recovers billing when Work shares the default home`,
    LIMIT,
    async () => {
      const { app, home, status, say } = await sharedHome(`lost-${row}`, true);
      try {
        writeFileSync(join(home, "test-login"), "chatgpt");
        writeFileSync(join(home, "lose-reply"), "");
        writeFileSync(join(home, "hold-later"), "");
        const path = row === "default" ? "codex" : `codex/${work}`;
        await app.page.goto(`applycalm://app/index.html#settings/${path}`);
        await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
        await beginKey(app.page, status, say);
        await shown(status.getByText(say("settings.providers.signInFailed")));
        unlinkSync(join(home, "before-read"));
        await shown(status.getByText(say("settings.providers.state.codexReadyApiKey")), {
          timeout: 5000,
        });
        assert.equal(await status.getByText(say("settings.providers.keyUnconfirmed")).count(), 1);
        await status.screenshot({ path: join(shots, `lost-${row}.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

void test("an older check cannot undo a shared folder warning", LIMIT, async () => {
  const { app, home, status, say } = await sharedHome("old-check", false);
  const wait = join(home, "before-read");
  try {
    const { page } = app;
    writeFileSync(join(home, "allow-first"), "");
    writeFileSync(wait, "");
    await page.goto(`applycalm://app/index.html#settings/codex/${work}`);
    const signIn = status.getByRole("button", {
      name: say("settings.providers.signIn"),
      exact: true,
    });
    await shown(signIn);
    const deadline = Date.now() + STEP_MS;
    while (!existsSync(join(home, "reading"))) {
      if (Date.now() > deadline) throw new Error("Side never started its check");
      await setImmediate();
    }
    chmodSync(home, 0o720);
    await signIn.click();
    const changed = status.getByText(say("settings.providers.state.codexHomeChanged"));
    await shown(changed);
    unlinkSync(wait);
    await page.evaluate(() => window.applycalm.getCodexOverview(null));
    await page.locator(`a[href$="settings/codex/${sideId}"]`).click();
    await shown(page.getByRole("heading", { name: "Codex · Side", exact: true }));
    assert.equal(await changed.count(), 1);
    await status.screenshot({ path: join(shots, "changed.png") });
  } finally {
    chmodSync(home, 0o700);
    if (existsSync(wait)) unlinkSync(wait);
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
