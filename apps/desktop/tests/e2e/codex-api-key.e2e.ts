// Settings signs Codex in with an OpenAI API key, as T3 Code's "Sign-in method" and its key form
// (ProviderAuthenticationSection.tsx, CodexCliAuth.ts; Question 71). On made-up data in English and
// Arabic, at the usual and the smallest window. It keeps pictures in apps/desktop/dist/e2e/codex-api-key.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts codex-api-key
import assert from "node:assert/strict";
import { count } from "../../src/renderer/format.ts";
import { API_KEY_MOST } from "../../src/shared/settings-info.ts";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = fileURLToPath(new URL("../../dist/e2e/codex-api-key", import.meta.url));
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made up, and in no shape an OpenAI key has, so no secret scanner takes it for one.
const MADE_UP_KEY = "made-up-key-0001";

const statusOf = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
const buttonOf = (page: Page, say: Say, key: string) =>
  // Exact, as Arabic's Sign in is part of its Cancel sign-in.
  statusOf(page).getByRole("button", { name: say(key), exact: true });
const keyFieldOf = (page: Page, say: Say) =>
  statusOf(page).getByLabel(say("settings.providers.apiKeyLabel"));

/** What the key's field is: hidden as it is typed, never filled in by the browser, and its most. */
const fieldFacts = () => {
  const field = document.querySelector("[data-part=status] form input");
  if (!(field instanceof HTMLInputElement)) throw new Error("The status row has no field");
  return {
    type: field.type,
    autocomplete: field.autocomplete,
    spellcheck: field.spellcheck,
    most: field.maxLength,
    dir: getComputedStyle(field).direction,
    caret: field.matches(":dir(rtl)") ? "rtl" : "ltr",
  };
};

const WANTED = {
  type: "password",
  autocomplete: "off",
  spellcheck: false,
  most: 16_384,
  dir: "ltr",
  caret: "ltr",
};

/** The sign-in method picker offers ChatGPT first, as T3 Code's Codex does, then the API key. */
async function pickKey(page: Page, say: Say): Promise<void> {
  const method = statusOf(page).locator("[data-part=codex-sign-in-method]");
  assert.equal(await method.count(), 1);
  await shown(method.getByText(say("settings.providers.methodChatGpt")));
  await method.click();
  await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
  await shown(method.getByText(say("settings.providers.methodApiKey")));
}

/** Sign in with "API key" opens the key's field under the row, which Cancel closes and empties. */
async function opensAndCancels(page: Page, say: Say, start: string): Promise<void> {
  await pickKey(page, say);
  await buttonOf(page, say, start).click();
  const field = keyFieldOf(page, say);
  await shown(field);
  const dir = await page.evaluate(() => document.documentElement.dir);
  assert.deepEqual(await page.evaluate(fieldFacts), { ...WANTED, dir, caret: dir });
  const connect = buttonOf(page, say, "settings.providers.connect");
  assert.equal(await connect.isDisabled(), true);
  await field.fill(" ");
  assert.equal(await connect.isDisabled(), true);
  await field.fill(MADE_UP_KEY);
  assert.deepEqual(await page.evaluate(fieldFacts), WANTED);
  assert.equal(await connect.isDisabled(), false);
  // While the field shows, its row offers only its Cancel.
  assert.equal(await buttonOf(page, say, start).count(), 0);
  await buttonOf(page, say, "settings.providers.cancelSignIn").click();
  await shownWhen(page, () => document.querySelector("[data-part=status] form") === null);
  await buttonOf(page, say, start).click();
  await shown(field);
  assert.equal(await field.inputValue(), "");
}

/** Connect sends the key and takes the field away, and the sign-in runs with its Cancel alone. */
async function connects(page: Page, say: Say): Promise<void> {
  await keyFieldOf(page, say).fill(MADE_UP_KEY);
  await buttonOf(page, say, "settings.providers.connect").click();
  await shown(buttonOf(page, say, "settings.providers.cancelSignIn"));
  await shownWhen(page, () => document.querySelector("[data-part=status] form") === null);
  assert.equal(await buttonOf(page, say, "settings.providers.openSignIn").count(), 0);
}

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, a signed-out Codex signs in with an API key`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await startApp(freshFolder(`codex-api-key-${language}`), {
      language,
      appearance: "light",
    });
    try {
      const { page } = app;
      await openScreen(page, "settings/codex/signed-out");
      await shown(statusOf(page));
      await statusOf(page).screenshot({ path: join(shots, `${language}-method.png`) });
      await opensAndCancels(page, say, "settings.providers.signIn");
      await page.screenshot({ path: join(shots, `${language}-key-usual.png`) });
      await setPageSize(page, { width: 960, height: 640 });
      await keyFieldOf(page, say).scrollIntoViewIfNeeded();
      await shown(keyFieldOf(page, say));
      await page.screenshot({ path: join(shots, `${language}-key-smallest.png`) });
      await connects(page, say);
    } finally {
      await app.close();
    }
  });

  void test(`in ${language}, a signed-in Codex changes account to an API key`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await startApp(freshFolder(`codex-api-key-change-${language}`), {
      language,
      appearance: "dark",
    });
    try {
      const { page } = app;
      await openScreen(page, "settings");
      await shown(statusOf(page));
      await statusOf(page).screenshot({ path: join(shots, `${language}-change-method-dark.png`) });
      await opensAndCancels(page, say, "settings.providers.changeAccount");
      await page.screenshot({ path: join(shots, `${language}-change-dark.png`) });
      await connects(page, say);
    } finally {
      await app.close();
    }
  });
}

void test(
  "only the selected account receives the key and Settings keeps no copy",
  LIMIT,
  async () => {
    const folder = freshFolder("key-account");
    const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
    const home = join(folder, "codex-accounts", id, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    const say = messagesOf("en");
    const app = await startApp(folder, {
      language: "en",
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [{ id, name: "Work" }],
    });
    try {
      const { page } = app;
      await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
      const start = buttonOf(page, say, "settings.providers.signIn");
      await shown(start);
      await pickKey(page, say);
      const field = keyFieldOf(page, say);
      await start.click();
      await shown(field);
      await field.fill(`${MADE_UP_KEY}-refused`);
      await field.press("Enter");
      await shown(statusOf(page).getByText(say("settings.providers.signInFailed")));
      assert.equal((await page.locator("body").innerText()).includes(MADE_UP_KEY), false);
      await start.click();
      await shown(field);
      assert.equal(await field.inputValue(), "");
      await field.fill(` ${MADE_UP_KEY} `);
      await field.press("Enter");
      await shown(statusOf(page).getByText(say("settings.providers.signedInDone")));
      await shown(buttonOf(page, say, "settings.providers.changeAccount"));
      assert.equal(readFileSync(join(home, "test-login"), "utf8"), "apiKey");
      assert.equal(
        readFileSync(join(folder, "settings.json"), "utf8").includes(MADE_UP_KEY),
        false,
      );
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Cancel after Codex saved the key shows the current billing method`,
    LIMIT,
    async () => {
      const folder = freshFolder(`key-cancel-${language}`);
      const id = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
      const home = join(folder, "codex-accounts", id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      const marker = join(home, "test-login");
      writeFileSync(marker, "chatgpt");
      writeFileSync(join(home, "hold-reply"), "");
      const say = messagesOf(language);
      const app = await startApp(folder, {
        language,
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work" }],
      });
      try {
        const { page } = app;
        await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
        const status = statusOf(page);
        await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
        await pickKey(page, say);
        const change = buttonOf(page, say, "settings.providers.changeAccount");
        await change.click();
        await shown(keyFieldOf(page, say));
        await connects(page, say);
        const deadline = Date.now() + STEP_MS;
        while (readFileSync(marker, "utf8") !== "apiKey") {
          if (Date.now() > deadline) throw new Error("Codex never saved the key");
          await setImmediate();
        }
        const read = join(home, "before-read");
        writeFileSync(read, "");
        try {
          await buttonOf(page, say, "settings.providers.cancelSignIn").click();
          await shown(status.getByText(say("settings.providers.signInCancelling")));
          assert.equal(await buttonOf(page, say, "settings.providers.copySignInLink").count(), 0);
          assert.equal(await buttonOf(page, say, "settings.providers.openSignIn").count(), 0);
          await status.screenshot({ path: join(shots, `${language}-cancelling.png`) });
        } finally {
          unlinkSync(read);
        }
        await shown(change);
        assert.equal(
          await status.getByText(say("settings.providers.state.codexReadyApiKey")).count(),
          1,
        );
        assert.equal(await status.getByText(say("settings.providers.signInCancelled")).count(), 0);
        assert.equal(await status.getByText(say("settings.providers.signedInDone")).count(), 0);
        const alert = status.getByRole("alert");
        await shown(alert.getByText(say("settings.providers.keyUnconfirmed")));
        const width = await alert.evaluate((line) => line.getBoundingClientRect().width);
        assert.ok(
          width > (await status.evaluate((row) => row.getBoundingClientRect().width)) * 0.8,
        );
        await status.screenshot({ path: join(shots, `${language}-cancel.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";

async function namedAccount(name: string, language: "en" | "ar" = "en", shared = false) {
  const home = realpathSync(freshFolder(`${name}-home`));
  chmodSync(home, 0o700);
  const accounts = [{ id: WORK, name: "Work", home }];
  if (shared) accounts.push({ id: SIDE, name: "Side", home });
  const app = await startApp(freshFolder(name), {
    language,
    appearance: "light",
    codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
    codexAccounts: accounts,
  });
  return { app, home, say: messagesOf(language) };
}

void test("Cancel during the named folder check keeps the key out of Codex", LIMIT, async () => {
  const { app, home } = await namedAccount("early-cancel");
  try {
    const result = await app.page.evaluate(
      async ({ account, key }) => {
        const login = window.applycalm.signInCodexKey(account, key);
        await window.applycalm.cancelCodexSignIn();
        return login;
      },
      { account: WORK, key: MADE_UP_KEY },
    );
    assert.equal(existsSync(join(home, "test-login")), false);
    assert.deepEqual(result, { kind: "cancelled" });
  } finally {
    await app.close();
  }
});

async function openWorkKey(page: Page, say: Say) {
  await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
  const start = buttonOf(page, say, "settings.providers.signIn");
  await shown(start);
  await pickKey(page, say);
  await start.click();
  const field = keyFieldOf(page, say);
  await shown(field);
  return field;
}

void test(
  "two named accounts sharing a Codex folder show the same billing method",
  LIMIT,
  async () => {
    const { app, say } = await namedAccount("shared-key", "en", true);
    try {
      const { page } = app;
      const field = await openWorkKey(page, say);
      const side = page.locator(`a[href$="settings/codex/${SIDE}"]`);
      await shown(side.getByText(say("settings.providers.status.signedOut")));
      await field.fill(MADE_UP_KEY);
      await field.press("Enter");
      await shown(statusOf(page).getByText(say("settings.providers.signedInDone")));
      await side.click();
      await shown(page.getByRole("heading", { name: "Codex · Side", exact: true }));
      // Work's answer sends Side, which shares its folder, to check its own again.
      await shown(statusOf(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a model list failure after sign-in keeps the confirmed API billing method`,
    LIMIT,
    async () => {
      const { app, home, say } = await namedAccount(`no-models-${language}`, language);
      try {
        writeFileSync(join(home, "no-models"), "");
        const field = await openWorkKey(app.page, say);
        await field.fill(MADE_UP_KEY);
        await field.press("Enter");
        await shown(buttonOf(app.page, say, "settings.providers.cancelSignIn"), {
          state: "hidden",
        });
        const status = statusOf(app.page);
        assert.equal(await status.getByText(say("settings.providers.signedInDone")).count(), 1);
        await shown(status.getByText(say("settings.providers.state.codexKeyModelsFailed")));
        await shown(buttonOf(app.page, say, "settings.providers.changeAccount"));
        await status.screenshot({ path: join(shots, `${language}-no-models.png`) });
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, pasting a key at the limit trims spaces before the field can clip it`,
    LIMIT,
    async () => {
      const { app, say } = await namedAccount(`long-paste-${language}`, language);
      try {
        const field = await openWorkKey(app.page, say);
        const key = "k".repeat(16_383) + "z";
        await field.focus();
        const paste = async (value: string) => {
          const native = await field.evaluate((input, text) => {
            const data = new DataTransfer();
            data.setData("text/plain", text);
            return input.dispatchEvent(
              new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }),
            );
          }, value);
          if (native) await app.page.keyboard.insertText(value);
        };
        await paste(" " + key);
        assert.ok((await field.inputValue()) === key);
        assert.deepEqual(await app.page.evaluate(fieldFacts), WANTED);
        assert.equal(await buttonOf(app.page, say, "settings.providers.connect").isEnabled(), true);
        await field.selectText();
        await paste(key + "x");
        assert.equal(
          await buttonOf(app.page, say, "settings.providers.connect").isDisabled(),
          true,
        );
        const limit = count(API_KEY_MOST, language);
        const error = statusOf(app.page).getByText(say("settings.providers.keyTooLong", { limit }));
        await shown(error);
        assert.ok((await error.innerText()).includes(limit));
        assert.equal(await field.inputValue(), "");
        const dir = language === "ar" ? "rtl" : "ltr";
        assert.deepEqual(await app.page.evaluate(fieldFacts), { ...WANTED, dir, caret: dir });
        await statusOf(app.page).screenshot({ path: join(shots, `${language}-too-long.png`) });
        await field.fill(MADE_UP_KEY);
        assert.equal(await buttonOf(app.page, say, "settings.providers.connect").isEnabled(), true);
        await field.clear();
        await paste("made-up-\nkey-0001" + " ".repeat(16_384));
        assert.equal(await field.inputValue(), MADE_UP_KEY);
        await buttonOf(app.page, say, "settings.providers.connect").click();
        await shown(statusOf(app.page).getByText(say("settings.providers.signedInDone")), {
          timeout: 5000,
        });
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
