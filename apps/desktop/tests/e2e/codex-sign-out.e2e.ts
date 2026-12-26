import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";
const OWN = "codex-22222222-2222-4222-8222-222222222222";
const shots = fileURLToPath(new URL("../../dist/e2e/codex-sign-out", import.meta.url));
mkdirSync(shots, { recursive: true });

async function setup(language: "en" | "ar", name = "Work") {
  const folder = freshFolder("logout");
  const home = realpathSync(freshFolder("shared"));
  chmodSync(home, 0o700);
  const personal = join(folder, "codex-accounts", OWN, "home");
  mkdirSync(personal, { recursive: true, mode: 0o700 });
  const marker = join(home, "test-login");
  const other = join(personal, "test-login");
  writeFileSync(marker, "apiKey");
  writeFileSync(other, "chatgpt");
  const app = await startApp(
    folder,
    {
      language,
      appearance: language === "en" ? "light" : "dark",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [
        { id: WORK, name, home },
        { id: SIDE, name: "Side", home },
        { id: OWN, name: "Personal" },
      ],
    },
    { CODEX_HOME: freshFolder("another-default") },
  );
  return { app, folder, home, marker, other, say: messagesOf(language) };
}

const status = (page: Page) => page.locator("[data-part=provider-detail] [data-part=status]");
async function ask(page: Page, say: Say) {
  const button = page.getByRole("button", { name: say("settings.providers.signOut"), exact: true });
  assert.equal(await button.count(), 1, "the signed-in account offers Sign out");
  await shown(button);
  await button.click();
  const dialog = page.getByRole("alertdialog");
  await shown(dialog);
  return dialog;
}

async function confirm(page: Page, say: Say) {
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("settings.providers.signOut"), exact: true })
    .click();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, signing out affects only the selected folder and keeps its accounts`,
    LIMIT,
    async () => {
      const { app, folder, marker, other, say } = await setup(language);
      const { page } = app;
      try {
        await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
        await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
        await page.screenshot({ path: join(shots, `${language}-account.png`) });
        const dialog = await ask(page, say);
        await shown(dialog.getByText("Side", { exact: true }));
        assert.ok((await dialog.innerText()).includes("\u2068Work\u2069"));
        assert.doesNotMatch(await dialog.innerText(), /Personal/);
        await page.screenshot({ path: join(shots, `${language}-confirm.png`) });
        await page.keyboard.press("Escape");
        await shown(dialog, { state: "hidden" });
        assert.equal(readFileSync(marker, "utf8"), "apiKey");
        await ask(page, say);
        await confirm(page, say);
        const signedOut = status(page).getByText(say("settings.providers.state.codexSignedOut"));
        await shown(signedOut);
        assert.equal(
          await status(page).evaluate((row) => row.contains(document.activeElement)),
          true,
        );
        assert.equal(existsSync(marker), false);
        assert.equal(readFileSync(other, "utf8"), "chatgpt");
        await shown(
          page
            .locator('a[href$="settings/codex"]')
            .getByText(say("settings.providers.status.signedOut")),
        );
        assert.equal(
          await page.getByText(say("settings.providers.removeHelp"), { exact: true }).count(),
          1,
        );
        await page.screenshot({ path: join(shots, `${language}-result.png`) });
        await page.evaluate((id) => {
          location.hash = `settings/codex/${id}`;
        }, SIDE);
        await shown(page.getByRole("heading", { name: /Side/ }));
        await shown(signedOut);
        assert.ok(readFileSync(join(folder, "settings.json"), "utf8").includes(WORK));
        await page.evaluate((id) => {
          location.hash = `settings/codex/${id}`;
        }, OWN);
        await shown(status(page).getByText(say("settings.providers.state.codexReadyChatGpt")));
        await ask(page, say);
        await confirm(page, say);
        await shown(signedOut);
        assert.equal(existsSync(other), false);
        assert.ok(existsSync(dirname(other)));
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a refused logout can be retried, and a changed folder blocks the retry",
  LIMIT,
  async () => {
    const { app, home, marker, say } = await setup("en");
    const { page } = app;
    try {
      const refuse = join(home, "refuse-logout");
      writeFileSync(refuse, "");
      await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
      await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
      await ask(page, say);
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.signOutFailed")));
      assert.ok(existsSync(marker));
      unlinkSync(refuse);
      await ask(page, say);
      chmodSync(home, 0o777);
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.state.codexHomeChanged")));
      assert.ok(existsSync(marker));
    } finally {
      await app.close();
    }
  },
);

void test(
  "the default Codex and a named account reflect a logout even after a lost reply",
  LIMIT,
  async () => {
    const home = realpathSync(freshFolder("default"));
    chmodSync(home, 0o700);
    const say = messagesOf("en");
    const marker = join(home, "test-login");
    writeFileSync(marker, "chatgpt");
    writeFileSync(join(home, "lose-logout"), "");
    const app = await startApp(
      freshFolder("default-app"),
      {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id: WORK, name: "Work", home }],
      },
      { CODEX_HOME: home },
    );
    const { page } = app;
    try {
      await setPageSize(page, { width: 960, height: 640 });
      await page.goto("applycalm://app/index.html#settings/codex");
      await shown(status(page).getByText(say("settings.providers.state.codexReadyChatGpt")));
      const work = page.locator(`a[href$="settings/codex/${WORK}"]`);
      await shown(work.getByText(say("settings.providers.status.ready")));
      const dialog = await ask(page, say);
      assert.ok((await dialog.innerText()).includes("Work"));
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.state.codexSignedOut")));
      await shown(work.getByText(say("settings.providers.status.signedOut")));
      assert.equal(existsSync(marker), false);
      assert.equal(await status(page).getByRole("alert").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("a Codex process reporting a different folder never receives logout", LIMIT, async () => {
  const { app, home, marker } = await setup("en");
  try {
    writeFileSync(join(home, "wrong-home"), "");
    const result = await app.page.evaluate((id) => window.applycalm.signOutCodex(id), WORK);
    assert.equal(existsSync(marker), true);
    assert.equal(result.kind, "failed");
  } finally {
    await app.close();
  }
});

void test("a signed-out account needs no model catalog", LIMIT, async () => {
  const { app, home, marker } = await setup("en");
  try {
    writeFileSync(join(home, "fail-catalog"), "");
    const result = await app.page.evaluate((id) => window.applycalm.signOutCodex(id), WORK);
    assert.equal(existsSync(marker), false);
    assert.equal(result.kind, "signedOut");
  } finally {
    await app.close();
  }
});

void test("signing out through Side clears Work’s earlier failure", LIMIT, async () => {
  const { app, home, marker, say } = await setup("en");
  const { page } = app;
  try {
    const refuse = join(home, "refuse-logout");
    writeFileSync(refuse, "");
    await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
    await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    await ask(page, say);
    await confirm(page, say);
    await shown(status(page).getByRole("alert"));
    unlinkSync(refuse);
    await page.locator(`a[href$="settings/codex/${SIDE}"]`).click();
    await shown(page.getByRole("heading", { name: "Codex · Side", exact: true }));
    // Work's answer sends Side, which shares its folder, to check its own again.
    await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    await ask(page, say);
    await confirm(page, say);
    await shown(status(page).getByText(say("settings.providers.state.codexSignedOut")));
    await page.locator(`a[href$="settings/codex/${WORK}"]`).click();
    await shown(page.getByRole("heading", { name: "Codex · Work", exact: true }));
    assert.equal(await status(page).getByRole("alert").count(), 0);
    assert.doesNotThrow(
      () => writeFileSync(marker, "chatgpt", { flag: "wx" }),
      "sign-out must remove the previous login",
    );
    await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
    await shown(status(page).getByText(say("settings.providers.state.codexReadyChatGpt")));
    assert.equal(await status(page).getByRole("alert").count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "an externally managed account cannot sign out through the page or bridge",
  LIMIT,
  async () => {
    const { app, marker, say } = await setup("en");
    try {
      writeFileSync(marker, "amazonBedrock");
      await app.page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
      await shown(
        status(app.page).getByText(say("settings.providers.state.codexReady"), { exact: true }),
      );
      const offered = await status(app.page)
        .getByRole("button", { name: say("settings.providers.signOut") })
        .count();
      const result = await app.page.evaluate((id) => window.applycalm.signOutCodex(id), WORK);
      assert.deepEqual([offered, result.kind, existsSync(marker)], [0, "failed", true]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "changing the default folder link during confirmation cannot sign out another login",
  LIMIT,
  async () => {
    const root = freshFolder("linked");
    const first = freshFolder("first");
    const second = freshFolder("second");
    const link = join(root, "codex");
    for (const dir of [first, second]) writeFileSync(join(dir, "test-login"), "apiKey");
    symlinkSync(first, link, "dir");
    const app = await startApp(
      freshFolder("link-app"),
      {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      },
      { CODEX_HOME: link },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await page.goto("applycalm://app/index.html#settings/codex");
      await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
      await ask(page, say);
      unlinkSync(link);
      symlinkSync(second, link, "dir");
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.signingOut")), {
        state: "hidden",
      });
      await page.evaluate(() => window.applycalm.getCodexOverview(null));
      assert.equal(existsSync(join(second, "test-login")), true);
      assert.equal(existsSync(join(first, "test-login")), true);
      await shown(status(page).getByRole("alert"));
      await ask(page, say);
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.state.codexSignedOut")));
      assert.ok(!existsSync(join(second, "test-login")));
    } finally {
      await app.close();
    }
  },
);

void test(
  "a refusal from a different home cannot turn into a signed-out status",
  LIMIT,
  async () => {
    const { app, home, marker, say } = await setup("en");
    const { page } = app;
    try {
      await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
      await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
      await ask(page, say);
      writeFileSync(join(home, "wrong-home"), "");
      await confirm(page, say);
      await shown(status(page).getByText(say("settings.providers.signingOut")), {
        state: "hidden",
      });
      assert.equal(existsSync(marker), true);
      assert.equal(
        await status(page).getByText(say("settings.providers.state.codexSignedOut")).count(),
        0,
      );
      assert.equal(await status(page).getByRole("alert").count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test("a full-length name fits in the Arabic confirmation", LIMIT, async () => {
  const { app, say } = await setup("ar", "W".repeat(60));
  const { page } = app;
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await page.goto(`applycalm://app/index.html#settings/codex/${WORK}`);
    await shown(status(page).getByText(say("settings.providers.state.codexReadyApiKey")));
    const dialog = await ask(page, say);
    await page.screenshot({ path: join(shots, "ar-long.png") });
    assert.ok(await dialog.getByRole("heading").evaluate((el) => el.scrollWidth <= el.clientWidth));
  } finally {
    await app.close();
  }
});

void test("a custom provider can stay ready after removing the OpenAI login", LIMIT, async () => {
  const { app, home, marker } = await setup("en");
  try {
    writeFileSync(join(home, "custom-provider"), "");
    const result = await app.page.evaluate((id) => window.applycalm.signOutCodex(id), WORK);
    assert.ok(!existsSync(marker));
    assert.equal(result.kind, "signedOut");
    assert.equal(result.overview.state, "ready");
    assert.equal(result.overview.accountKind, null);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
