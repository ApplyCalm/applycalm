import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
const account = "codex-11111111-1111-4111-8111-111111111111";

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
      const result = await app.page.evaluate(() =>
        window.applycalm.signInCodexKey(null, "made-up-key-0001"),
      );
      assert.equal(result.kind, "signedIn");
      assert.equal(statSync(home).mode & 0o077, 0);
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
  mkdirSync(home, { recursive: true });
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
    await shown(detail.getByRole("heading", { name: "Work", exact: true }));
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

void test("the app never came to the front while the tests ran", neverInFront);
