// A Codex folder the person named for an account, which others on this computer can change after
// it was added (ARCHITECTURE §3.4): no Codex starts there, and the run and Settings say why.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts codex-home
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  fakeTasksFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Pictures of the run's end and the account's page, for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "codex-home",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const ID = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";

void test(
  `in ar, an account whose Codex folder others can now change starts no Codex`,
  LIMIT,
  async () => {
    const userData = freshFolder(`codex-home-ar`);
    const home = realpathSync(freshFolder(`codex-home-ar-folder`));
    const calls = firstTurnCalls(forms.pageUrl("greenhouse"));
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
    chmodSync(home, 0o777);
    const app = await startApp(userData, {
      language: "ar",
      appearance: "light",
      codexAccounts: [{ id: ID, name: "Side", home }],
      codexAccount: ID,
    });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await send(page, say, forms.pageUrl("employer"));
      await shown(page.getByText(say("run.ended.homeChanged")), { timeout: STEP_MS });
      await page.screenshot({ path: join(shots, `ar-run.png`) });
      // The picker's models column says why it lists none.
      await page.locator("[data-part=agent-picker]").click();
      const models = page.locator("[data-part=agent-popup] [data-part=agent-models]");
      await shown(models.getByText(say("composer.homeChanged")), { timeout: STEP_MS });
      await page.screenshot({ path: join(shots, `ar-picker.png`) });
      // The words name this account in Settings, and the button under them opens it.
      const opens = say("run.fix.open", { name: "Codex" });
      await models.getByRole("link", { name: opens }).click();
      await shown(models, { state: "detached" });
      const detail = page.locator("[data-part=provider-detail]");
      await shown(detail.getByText(say("settings.providers.state.codexHomeChanged")), {
        timeout: STEP_MS,
      });
      await shown(detail.getByText(say("settings.providers.status.homeChanged"), { exact: true }));
      await page.screenshot({ path: join(shots, `ar-account.png`) });
    } finally {
      await app.close();
      chmodSync(home, 0o700);
    }
  },
);

for (const kind of ["managed", "named"] as const)
  for (const [language, appearance] of [
    ["en", "light"],
    ["ar", "dark"],
  ] as const) {
    void test(
      `in ${language}, jobs, CV imports and Settings explain a linked account folder with a ${kind} home`,
      LIMIT,
      async () => {
        const data = freshFolder(`linked-account-${kind}-${language}`);
        const accounts = join(data, "codex-accounts");
        const moved = freshFolder(`moved-account-${kind}-${language}`);
        mkdirSync(join(moved, "home"), { mode: 0o700 });
        writeFileSync(
          join(moved, "provider.json"),
          JSON.stringify({ name: "Side", address: null }),
        );
        mkdirSync(accounts);
        symlinkSync(moved, join(accounts, ID), "dir");
        const account = { id: ID, name: "Work" };
        const home = kind === "named" ? realpathSync(freshFolder(`named-home-${language}`)) : null;
        if (home !== null) chmodSync(home, 0o700);
        const turns = [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")) }];
        writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
        const say = messagesOf(language);
        const app = await startApp(data, {
          language,
          appearance,
          codexAccounts: [home === null ? account : { ...account, home }],
          codexAccount: ID,
        });
        const { page } = app;
        // A named home is outside the linked folder, so only ApplyCalm's own folder changed.
        const named = kind === "named";
        try {
          await send(page, say, forms.pageUrl("employer"));
          const ended = named ? "run.ended.accountFolderChanged" : "run.ended.homeChanged";
          await shown(page.getByText(say(ended)), { timeout: STEP_MS });
          await page.locator("[data-part=agent-picker]").click();
          const models = page.locator("[data-part=agent-popup] [data-part=agent-models]");
          const why = named ? "composer.accountFolderChanged" : "composer.homeChanged";
          await shown(models.getByText(say(why)), { timeout: STEP_MS });
          await page.keyboard.press("Escape");
          await page.goto("applycalm://app/index.html#cv/import");
          await dropFile(page, "lina.pdf");
          await page.getByRole("button", { name: say("import.find") }).click();
          const refused = named
            ? "import.refused.accountFolderChanged"
            : "import.refused.homeChanged";
          const again = { again: say("import.findAgain") };
          await shown(page.getByText(say(refused, again)), { timeout: STEP_MS });
          assert.equal(existsSync(fakeTasksFile(data)), false);
          const view = await page.evaluate((id) => window.applycalm.getCodexOverview(id), ID);
          assert.equal(view.state, "homeChanged");
          assert.equal(view.accountFolderChanged, named ? true : undefined);
          await page.goto(`applycalm://app/index.html#settings/codex/${ID}`);
          const words = named
            ? "settings.providers.state.codexAccountFolderChanged"
            : "settings.providers.state.codexHomeChanged";
          const detail = page.locator("[data-part=provider-detail]");
          await shown(detail.getByText(say(words)), { timeout: STEP_MS });
        } finally {
          await app.close();
        }
      },
    );
  }

void test("Settings refuses a redirected account with Codex installed", LIMIT, async () => {
  const data = freshFolder("redirect-installed");
  const other = freshFolder("second-installed");
  chmodSync(other, 0o700);
  const folder = join(data, "codex-accounts", ID);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  symlinkSync(other, join(folder, "home"), "dir");
  writeFileSync(join(other, "test-login"), "chatgpt");
  writeFileSync(join(other, "watch-start"), "");
  const say = messagesOf("ar");
  const app = await startApp(data, {
    language: "ar",
    appearance: "light",
    codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
    codexAccounts: [{ id: ID, name: "Work" }],
    codexAccount: ID,
  });
  const { page } = app;
  try {
    const view = await page.evaluate((id) => window.applycalm.getCodexOverview(id), ID);
    assert.equal(view.state, "homeChanged");
    assert.equal(view.accountKind, null);
    assert.equal(existsSync(join(other, "started")), false);
    await send(page, say, forms.pageUrl("employer"));
    await shown(page.getByText(say("run.ended.homeChanged")), { timeout: STEP_MS });
    await page.goto("applycalm://app/index.html#cv/import");
    await dropFile(page, "lina.pdf");
    await page.getByRole("button", { name: say("import.find") }).click();
    const again = { again: say("import.findAgain") };
    await shown(page.getByText(say("import.refused.homeChanged", again)), { timeout: STEP_MS });
    assert.equal(existsSync(fakeTasksFile(data)), false);
  } finally {
    await app.close();
  }
});

for (const change of ["removed", "shared"] as const) {
  void test(
    `a check discards the login if the account is ${change} during the read`,
    LIMIT,
    async () => {
      const data = freshFolder("during-" + change);
      const home = realpathSync(freshFolder("private-" + change));
      chmodSync(home, 0o700);
      writeFileSync(join(home, "before-read"), "");
      writeFileSync(join(home, "test-login"), "chatgpt");
      writeFileSync(join(home, "watch-catalog"), "");
      const app = await startApp(data, {
        language: "en",
        appearance: "light",
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id: ID, name: "Work", home }],
      });
      try {
        const changeHome = async () => {
          await waitForCue(home, "reading", STEP_MS);
          if (change === "removed")
            await app.page.evaluate(
              (id) => window.applycalm.removeCodexAccount({ id, holdsDefault: false }),
              ID,
            );
          else chmodSync(home, 0o777);
          unlinkSync(join(home, "before-read"));
        };
        const [view] = await Promise.all([
          app.page.evaluate((id) => window.applycalm.getCodexOverview(id), ID),
          changeHome(),
        ]);
        assert.equal(existsSync(join(home, "read-catalog")), false);
        assert.equal(view.state, "homeChanged");
        assert.equal(view.accountKind, null);
      } finally {
        rmSync(join(home, "before-read"), { force: true });
        chmodSync(home, 0o700);
        await app.close();
      }
    },
  );
}

void test("the default folder disappears during an account check", LIMIT, async () => {
  const user = freshFolder("default-user");
  const home = join(user, ".codex");
  mkdirSync(home, { mode: 0o700 });
  writeFileSync(join(home, "before-read"), "");
  writeFileSync(join(home, "test-login"), "chatgpt");
  const app = await startApp(
    freshFolder("default-check"),
    {
      language: "en",
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
    },
    { HOME: user },
  );
  try {
    const move = async () => {
      await waitForCue(home, "reading", STEP_MS);
      renameSync(home, join(user, "previous"));
    };
    const [view] = await Promise.all([
      app.page.evaluate(() => window.applycalm.getCodexOverview(null)),
      move(),
    ]);
    assert.equal(view.state, "homeChanged");
    assert.equal(view.accountKind, null);
  } finally {
    rmSync(join(home, "before-read"), { force: true });
    await app.close();
  }
});

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `Cancel after a key is saved still warns about billing if the home changes, in ${language}`,
    LIMIT,
    async () => {
      const data = freshFolder("cancel-key");
      const home = join(data, "codex-accounts", ID, "home");
      mkdirSync(home, { recursive: true, mode: 0o700 });
      writeFileSync(join(home, "hold-reply"), "");
      const app = await startApp(data, {
        language,
        appearance,
        codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
        codexAccounts: [{ id: ID, name: "Work" }],
      });
      const { page } = app;
      const say = messagesOf(language);
      try {
        await page.goto(`applycalm://app/index.html#settings/codex/${ID}`);
        const status = page.locator("[data-part=provider-detail] [data-part=status]");
        const start = status.getByRole("button", {
          name: say("settings.providers.signIn"),
          exact: true,
        });
        await shown(start);
        await status.locator("[data-part=codex-sign-in-method]").click();
        await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
        await start.click();
        const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
        await shown(field);
        await field.fill("made-up-key-0001");
        await field.press("Enter");
        await waitForCue(home, "test-login", STEP_MS);
        chmodSync(home, 0o777);
        await status.getByRole("button", { name: say("settings.providers.cancelSignIn") }).click();
        await shown(status.getByText(say("settings.providers.state.codexHomeChanged")));
        assert.equal(readFileSync(join(home, "test-login"), "utf8"), "apiKey");
        assert.equal(await status.getByText(say("settings.providers.keyMayBill")).count(), 1);
      } finally {
        chmodSync(home, 0o700);
        await app.close();
      }
    },
  );

void test("Codex reporting a different home receives neither login request", LIMIT, async () => {
  const home = realpathSync(freshFolder("wrong-home"));
  chmodSync(home, 0o700);
  const app = await startApp(freshFolder("wrong-login"), {
    language: "en",
    appearance: "light",
    codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
    codexAccounts: [{ id: ID, name: "Work", home }],
  });
  try {
    writeFileSync(join(home, "wrong-home"), "");
    for (const method of ["chatgpt", "apiKey"] as const) {
      const result = await app.page.evaluate(
        ({ account, key }) =>
          key === null
            ? window.applycalm.signInCodex(account)
            : window.applycalm.signInCodexKey(account, key),
        { account: ID, key: method === "chatgpt" ? null : "made-up-key-0001" },
      );
      assert.doesNotThrow(() => unlinkSync(join(home, "initialized")), method);
      assert.equal(existsSync(join(home, "login-request")), false, method);
      assert.equal(existsSync(join(home, "test-login")), false);
      // The key never reached Codex, so nothing says it may bill.
      assert.deepEqual(result, { kind: "failed" }, method);
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
