import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { startFormServer } from "../forms/server.ts";
import { appendOnlyFolder, openFolder } from "./append-only.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const id = "codex-33333333-3333-4333-8333-333333333333";

async function setup(language: "en" | "ar") {
  const data = freshFolder("remove-" + language);
  const home = join(data, "codex-accounts", id, "home");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const login = join(home, "test-login");
  writeFileSync(login, "chatgpt");
  const form = forms.pageUrl("greenhouse");
  const turns = [{ calls: firstTurnCalls(form), waits: true }];
  writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
  const app = await startApp(
    data,
    {
      language,
      appearance: language === "en" ? "light" : "dark",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexAccounts: [{ id, name: "Work" }],
      codexAccount: id,
    },
    { CODEX_HOME: freshFolder("default-" + language) },
  );
  return { app, form, home, login };
}

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, Remove keeps an active job's account until Stop`, LIMIT, async () => {
    const { app, form, home, login } = await setup(language);
    const { page } = app;
    const say = messagesOf(language);
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await send(page, say, forms.pageUrl("employer"));
      await siteCard(page, say, form);
      const job = shownId(page);
      await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
      const status = page.locator("[data-part=provider-detail] [data-part=status]");
      await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")), {
        timeout: STEP_MS,
      });
      const row = page.locator("[data-part=account-remove]");
      const remove = async () => {
        await shown(row);
        await row.getByRole("button").click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: say("remove.confirm"), exact: true })
          .click();
      };
      await remove();
      const alert = row.getByRole("alert");
      await shown(alert, { timeout: STEP_MS });
      assert.equal(await alert.innerText(), say("settings.providers.removeBusy"));
      assert.ok(
        await alert.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 1));
        }),
        "the last line should be visible after confirming Remove",
      );
      assert.equal(existsSync(login), true);
      assert.equal(
        (await page.evaluate(() => window.applycalm.getSettings())).settings.codexAccount,
        id,
      );
      await page.evaluate((application) => window.applycalm.stopJob(application), job);
      await remove();
      await shown(row, { state: "hidden", timeout: STEP_MS });
      assert.equal(existsSync(home), false);
      assert.deepEqual(
        (await page.evaluate(() => window.applycalm.getSettings())).settings.codexAccounts,
        [],
      );
    } finally {
      await app.close();
    }
  });
}

for (const action of ["after-save", "before-read"] as const) {
  void test(
    `Remove protects only the default folder while Codex waits at ${action}`,
    LIMIT,
    async () => {
      const data = freshFolder("remove-" + action);
      const side = "codex-22222222-2222-4222-8222-222222222222";
      const home = join(data, "codex-accounts", id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      mkdirSync(join(data, "codex-accounts", side, "home"), { recursive: true, mode: 0o700 });
      const app = await startApp(
        data,
        {
          language: "en",
          appearance: "light",
          codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
          codexAccounts: [
            { id, name: "Work" },
            { id: side, name: "Side" },
          ],
        },
        { CODEX_HOME: home },
      );
      const { page } = app;
      const hold = join(home, action);
      try {
        const { defaultId } = await page.evaluate(() => window.applycalm.getCodexOverview(null));
        assert.ok(defaultId);
        writeFileSync(hold, "");
        const active =
          action === "after-save"
            ? page.evaluate(
                (token) => window.applycalm.signInCodexKey(null, "made-up-key-0001", token),
                defaultId,
              )
            : page.evaluate(() => window.applycalm.getCodexOverview(null));
        const remove = (account: string) =>
          page.evaluate((key) => window.applycalm.removeCodexAccount(key), account);
        try {
          await waitForCue(home, action === "after-save" ? "saved" : "reading", STEP_MS);
          assert.notEqual(await remove(side), "busy");
          assert.equal(await remove(id), "busy");
          assert.ok(existsSync(home));
        } finally {
          rmSync(hold, { force: true });
          await active;
        }
        if (action === "after-save") assert.ok(existsSync(join(home, "test-login")));
        assert.notEqual(await remove(id), "busy");
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Remove says the default sign-in in its folder goes too`,
    LIMIT,
    async () => {
      const data = freshFolder(`remove-default-${language}`);
      const home = join(data, "codex-accounts", id, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      writeFileSync(join(home, "test-login"), "chatgpt");
      const app = await startApp(
        data,
        {
          language,
          appearance: language === "en" ? "light" : "dark",
          codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
          codexAccounts: [{ id, name: "Work" }],
        },
        { CODEX_HOME: home },
      );
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
        // Checks run in turn, the default's first, and Remove waits for a check in its folder.
        const status = page.locator("[data-part=provider-detail] [data-part=status]");
        await shown(status.getByText(say("settings.providers.state.codexReadyChatGpt")), {
          timeout: STEP_MS,
        });
        const row = page.locator("[data-part=account-remove]");
        await shown(row.getByText(say("settings.providers.removeHelpDefault")));
        await row.getByRole("button").click();
        const dialog = page.getByRole("alertdialog");
        await shown(dialog.getByText(say("settings.providers.removeMadeDefault")));
        await dialog.getByRole("button", { name: say("remove.confirm"), exact: true }).click();
        // The default sign-in went with the folder, so Settings says so without Check again.
        await shown(status.getByText(say("settings.providers.state.codexDefaultUnusable")), {
          timeout: STEP_MS,
        });
        assert.equal(existsSync(home), false);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "Remove warns about the default sign-in when the account's own check cannot run",
  LIMIT,
  async () => {
    const data = freshFolder("remove-default-unchecked");
    const home = join(data, "codex-accounts", id, "home");
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(join(home, "test-login"), "chatgpt");
    // Others can write to the folder, so the account's check refuses it, yet Remove deletes it.
    chmodSync(home, 0o775);
    const app = await startApp(
      data,
      {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work" }],
      },
      { CODEX_HOME: home },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
      // The account's own check refuses the folder, after the default's check has ended.
      const detail = page.locator("[data-part=provider-detail]");
      await shown(detail.getByText(say("settings.providers.state.codexHomeChanged")), {
        timeout: STEP_MS,
      });
      const row = page.locator("[data-part=account-remove]");
      await shown(row.getByText(say("settings.providers.removeHelpDefault")));
      await row.getByRole("button").click();
      const dialog = page.getByRole("alertdialog");
      await shown(dialog.getByText(say("settings.providers.removeMadeDefault")));
      await dialog.getByRole("button", { name: say("remove.confirm"), exact: true }).click();
      // The account's page is gone once its folder is, and the page shows the person's own Codex.
      await shown(row, { state: "hidden", timeout: STEP_MS });
      assert.equal(existsSync(home), false);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Remove warns about the default sign-in in a folder Codex can't save in",
  LIMIT,
  async () => {
    const data = freshFolder("remove-default-append-only");
    const home = join(data, "codex-accounts", id, "home");
    mkdirSync(dirname(home), { recursive: true, mode: 0o700 });
    appendOnlyFolder(home);
    writeFileSync(join(home, "test-login"), "chatgpt");
    const app = await startApp(
      data,
      {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id, name: "Work" }],
      },
      { CODEX_HOME: home },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
      // The sign-in is still in the folder, so the person learns Remove takes it.
      const row = page.locator("[data-part=account-remove]");
      await shown(row.getByText(say("settings.providers.removeHelpDefault")), {
        timeout: STEP_MS,
      });
    } finally {
      await app.close();
      openFolder(home);
    }
  },
);

void test("Remove stops the managed account's own background check", LIMIT, async () => {
  const { app, home } = await setup("en");
  const hold = join(home, "before-read");
  try {
    writeFileSync(hold, "");
    const checking = app.page.evaluate((key) => window.applycalm.getCodexOverview(key), id);
    const settled = Promise.allSettled([checking]);
    try {
      await waitForCue(home, "reading", STEP_MS);
      const result = await app.page.evaluate((key) => window.applycalm.removeCodexAccount(key), id);
      assert.notEqual(result, "busy");
      assert.equal(existsSync(home), false);
    } finally {
      rmSync(hold, { force: true });
      await settled;
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
