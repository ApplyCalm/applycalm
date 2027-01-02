import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Locator } from "playwright-core";
import { KEY_CODEX } from "../key-codex-program.ts";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const neverInFront = watchFront();
const codexPath = KEY_CODEX;
const account = "codex-11111111-1111-4111-8111-111111111111";

for (const [language, method] of [
  ["en", "apiKey"],
  ["ar", "chatgpt"],
] as const) {
  void test(
    `${method} cannot replace a different default login after Settings opens`,
    LIMIT,
    async () => {
      const data = freshFolder("switch-login");
      const home = freshFolder("first-login");
      const other = freshFolder("other-login");
      const link = join(data, "default");
      symlinkSync(home, link, "dir");
      writeFileSync(join(other, "test-login"), "chatgpt");
      for (const dir of [home, other]) writeFileSync(join(dir, "watch-login"), "");
      const app = await startApp(
        data,
        { language, appearance: "light", codexPath },
        { CODEX_HOME: link },
      );
      const { page } = app;
      const say = messagesOf(language);
      const status = page.locator("[data-part=provider-detail] [data-part=status]");
      try {
        await page.goto("applycalm://app/index.html#settings/codex");
        const button = status.getByRole("button", {
          name: say("settings.providers.signIn"),
          exact: true,
        });
        await shown(button);
        const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
        if (method === "apiKey") {
          await status.locator("[data-part=codex-sign-in-method]").click();
          await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
          await button.click();
          await shown(field);
          await field.fill("made-up-key-0001");
        }
        unlinkSync(link);
        symlinkSync(other, link, "dir");
        if (method === "apiKey") await field.press("Enter");
        else await button.click();
        await shown(
          status
            .getByRole("alert")
            .or(status.getByText(say("settings.providers.signedInDone")))
            .first(),
        );
        if (method === "apiKey")
          assert.equal(readFileSync(join(other, "test-login"), "utf8"), "chatgpt");
        for (const dir of [home, other])
          assert.equal(existsSync(join(dir, "login-request")), false);
        await shown(status.getByText(say("settings.providers.signInHomeChanged")));
        await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")));
        if (method === "apiKey") assert.equal(await field.count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

async function checkChangedFolder(status: Locator, say: ReturnType<typeof messagesOf>) {
  const detail = status.page().locator("[data-part=provider-detail]");
  await shown(detail.getByText(say("settings.providers.status.homeChanged"), { exact: true }));
  await shown(status.getByText(say("settings.providers.state.codexDefaultChanged")));
  assert.equal(await status.getByText(say("settings.providers.state.codexReadyApiKey")).count(), 0);
  assert.equal(
    await status.getByText(say("settings.providers.state.codexReadyChatGpt")).count(),
    0,
  );
  const name = say("settings.providers.signOut");
  assert.equal(await status.getByRole("button", { name, exact: true }).count(), 0);
}

for (const action of ["cancel", "moveAgain"] as const) {
  const title =
    action === "cancel"
      ? "Cancel stops the new default account check"
      : "Settings discards a login if the default folder changes again during the check";
  void test(title, LIMIT, async () => {
    const data = freshFolder("recheck");
    const home = freshFolder("previous");
    const other = freshFolder("current");
    const link = join(data, "default");
    const hold = join(other, "before-read");
    symlinkSync(home, link, "dir");
    writeFileSync(join(other, "test-login"), "chatgpt");
    writeFileSync(hold, "");
    const language = action === "cancel" ? "ar" : "en";
    const app = await startApp(
      data,
      { language, appearance: "dark", codexPath },
      { CODEX_HOME: link },
    );
    const { page } = app;
    const say = messagesOf(language);
    const status = page.locator("[data-part=provider-detail] [data-part=status]");
    try {
      await page.goto("applycalm://app/index.html#settings/codex");
      const start = status.getByRole("button", {
        name: say("settings.providers.signIn"),
        exact: true,
      });
      await shown(start);
      unlinkSync(link);
      symlinkSync(other, link, "dir");
      await start.click();
      await waitForCue(other, "reading", STEP_MS);
      if (action === "cancel") {
        await shown(status.getByText(say("settings.providers.signInChecking")));
        assert.equal(
          await status.getByText(say("settings.providers.state.codexSignedOut")).count(),
          0,
        );
        await status.getByRole("button", { name: say("settings.providers.cancelSignIn") }).click();
        // A stalled probe times out after 15 seconds even if Cancel does nothing.
        await shown(status.getByText(say("settings.providers.signInCancelled")), { timeout: 5000 });
      } else {
        writeFileSync(join(home, "test-login"), "apiKey");
        unlinkSync(link);
        symlinkSync(home, link, "dir");
        unlinkSync(hold);
        await shown(status.getByText(say("settings.providers.signInHomeChanged")));
      }
      await checkChangedFolder(status, say);
    } finally {
      if (existsSync(hold)) unlinkSync(hold);
      await app.close();
    }
  });
}

void test(
  "first sign-in creates only the default Codex folder under a linked profile",
  LIMIT,
  async () => {
    const user = freshFolder("new-user");
    const link = join(freshFolder("profile"), "user");
    symlinkSync(user, link, "dir");
    const home = join(user, ".codex");
    const app = await startApp(
      freshFolder("first-login"),
      {
        language: "en",
        appearance: "light",
        codexPath,
      },
      { HOME: link },
    );
    try {
      const view = await app.page.evaluate(() => window.applycalm.getCodexOverview(null));
      assert.equal(view.state, "signedOut");
      assert.equal(existsSync(home), false);
      const result = await app.page.evaluate(
        (id) => window.applycalm.signInCodexKey(null, "made-up-key-0001", id),
        view.defaultId,
      );
      assert.equal(result.kind, "signedIn");
      assert.equal(statSync(home).mode & 0o777, keptMode(0o700));
      assert.ok(existsSync(join(home, "test-login")));
    } finally {
      await app.close();
    }
  },
);

void test(
  "a managed folder replaced after Codex saves a key needs a new account",
  LIMIT,
  async () => {
    const data = freshFolder("managed-switch");
    const home = join(data, "codex-accounts", account, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(join(home, "after-save"), "");
    const app = await startApp(
      data,
      {
        language: "en",
        appearance: "light",
        codexPath,
        codexAccounts: [{ id: account, name: "Work" }],
      },
      { HOME: freshFolder("managed-user") },
    );
    try {
      const pending = app.page.evaluate(
        (id) => window.applycalm.signInCodexKey(id, "made-up-key-0001"),
        account,
      );
      await waitForCue(home, "saved", STEP_MS);
      renameSync(home, home + "-moved");
      writeFileSync(home, "");
      assert.equal((await pending).kind, "homeChanged");
    } finally {
      await app.close();
    }
  },
);

void test("an app-managed login works below a linked data folder", LIMIT, async () => {
  const data = freshFolder("data");
  const linked = join(freshFolder("links"), "data");
  symlinkSync(data, linked, "dir");
  const home = join(data, "codex-accounts", account, "home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const marker = join(home, "test-login");
  writeFileSync(marker, "chatgpt");
  const app = await startApp(
    linked,
    {
      language: "en",
      appearance: "light",
      codexPath,
      codexAccounts: [{ id: account, name: "Work" }],
    },
    { HOME: freshFolder("user") },
  );
  try {
    const result = await app.page.evaluate((id) => window.applycalm.signOutCodex(id), account);
    assert.equal(result.kind, "signedOut");
    assert.ok(!existsSync(marker));
  } finally {
    await app.close();
  }
});

void test(
  "Codex can use its linked default folder without a CODEX_HOME override",
  LIMIT,
  async () => {
    const user = freshFolder("user");
    const home = freshFolder("default");
    symlinkSync(home, join(user, ".codex"), "dir");
    writeFileSync(join(home, "test-login"), "apiKey");
    const app = await startApp(
      freshFolder("data"),
      {
        language: "en",
        appearance: "light",
        codexPath,
      },
      { HOME: user },
    );
    try {
      const view = await app.page.evaluate(() => window.applycalm.getCodexOverview(null));
      assert.equal(view.accountKind, "apiKey");
      const result = await app.page.evaluate(
        (id) => window.applycalm.signOutCodex(null, id),
        view.defaultId,
      );
      assert.equal(result.kind, "signedOut");
    } finally {
      await app.close();
    }
  },
);

void test("the Arabic default confirmation names an alias added in Settings", LIMIT, async () => {
  const home = realpathSync(freshFolder("alias"));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), "apiKey");
  const app = await startApp(
    freshFolder("data"),
    {
      language: "ar",
      appearance: "dark",
      codexPath,
    },
    { CODEX_HOME: home },
  );
  const { page } = app;
  const say = messagesOf("ar");
  const detail = page.locator("[data-part=provider-detail]");
  const ready = detail.getByText(say("settings.providers.state.codexReadyApiKey"));
  try {
    await page.goto("applycalm://app/index.html#settings/codex");
    await shown(ready);
    await detail.getByRole("button", { name: say("settings.providers.addAccount") }).click();
    const add = page.getByRole("dialog", { name: say("settings.providers.addAccountTitle") });
    await shown(add);
    await add
      .getByRole("textbox", { name: say("settings.providers.accountNameLabel") })
      .fill("Work");
    await add.getByRole("textbox", { name: say("settings.providers.accountHomeLabel") }).fill(home);
    await add.getByRole("button", { name: say("settings.providers.continueAdd") }).click();
    await shown(detail.getByRole("heading", { name: "Codex · Work", exact: true }));
    await shown(ready);
    await page.locator('a[href$="settings/codex"]').click();
    await shown(ready);
    await detail
      .getByRole("button", { name: say("settings.providers.signOut"), exact: true })
      .click();
    const dialog = page.getByRole("alertdialog");
    await shown(dialog);
    await page.screenshot({
      path: fileURLToPath(new URL("../../dist/e2e/codex-default-ar.png", import.meta.url)),
    });
    assert.ok((await dialog.innerText()).includes("Work"));
    assert.equal(
      await dialog.getByRole("heading").innerText(),
      say("settings.providers.signOutTitle", { name: say("settings.providers.ownCodex") }),
    );
  } finally {
    await app.close();
  }
});

void test("a broken default home cannot hide an independent named login", LIMIT, async () => {
  const home = realpathSync(freshFolder("named-codex"));
  chmodSync(home, 0o700);
  writeFileSync(join(home, "test-login"), "chatgpt");
  const link = join(freshFolder("default-loop"), "loop");
  symlinkSync(link, link, "dir");
  const app = await startApp(
    freshFolder("bad-default"),
    {
      language: "en",
      appearance: "light",
      codexPath,
      codexAccounts: [{ id: account, name: "Work", home }],
    },
    { CODEX_HOME: link },
  );
  try {
    const view = await app.page.evaluate((id) => window.applycalm.getCodexOverview(id), account);
    assert.equal(view.accountKind, "chatgpt");
    const own = await app.page.evaluate(() => window.applycalm.getCodexOverview(null));
    assert.equal(own.state, "error");
  } finally {
    await app.close();
  }
});

void test(
  "a default folder change lets the picker retry without removing an account",
  LIMIT,
  async () => {
    const data = freshFolder("picker-retry");
    const first = freshFolder("previous");
    const next = freshFolder("current");
    const link = join(data, "default");
    const hold = join(first, "before-read");
    symlinkSync(first, link, "dir");
    const app = await startApp(
      data,
      { language: "en", appearance: "light", codexPath },
      { CODEX_HOME: link },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, "https://sample.example/jobs/7");
      const picker = page.locator("[data-part=agent-picker]");
      await shown(picker);
      writeFileSync(hold, "");
      await picker.click();
      await waitForCue(first, "reading", STEP_MS);
      unlinkSync(link);
      symlinkSync(next, link, "dir");
      unlinkSync(hold);
      const popup = page.locator("[data-part=agent-popup]");
      await shown(popup.getByRole("button", { name: say("settings.providers.openCode.retry") }));
      assert.equal(await popup.getByText(say("composer.homeChanged")).count(), 0);
    } finally {
      if (existsSync(hold)) unlinkSync(hold);
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
