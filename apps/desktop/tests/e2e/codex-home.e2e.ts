// A Codex folder the person named for an account, which others on this computer can change after
// it was added (ARCHITECTURE §3.4): no Codex starts there, and the run and Settings say why.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts codex-home
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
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

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, an account whose Codex folder others can now change starts no Codex`,
    LIMIT,
    async () => {
      const userData = freshFolder(`codex-home-${language}`);
      const home = realpathSync(freshFolder(`codex-home-${language}-folder`));
      const calls = firstTurnCalls(forms.pageUrl("greenhouse"));
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
      chmodSync(home, 0o777);
      const app = await startApp(userData, {
        language,
        appearance: "light",
        codexAccounts: [{ id: ID, name: "Side", home }],
        codexAccount: ID,
      });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, forms.pageUrl("employer"));
        await shown(page.getByText(say("run.ended.homeChanged")), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${language}-run.png`) });
        // The picker's models column says why it lists none.
        await page.locator("[data-part=agent-picker]").click();
        const models = page.locator("[data-part=agent-popup] [data-part=agent-models]");
        await shown(models.getByText(say("composer.homeChanged")), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${language}-picker.png`) });
        await page.keyboard.press("Escape");
        await page.goto(`applycalm://app/index.html#settings/codex/${ID}`);
        const detail = page.locator("[data-part=provider-detail]");
        await shown(detail.getByText(say("settings.providers.state.codexHomeChanged")), {
          timeout: STEP_MS,
        });
        await shown(
          detail.getByText(say("settings.providers.status.homeChanged"), { exact: true }),
        );
        await page.screenshot({ path: join(shots, `${language}-account.png`) });
      } finally {
        await app.close();
        chmodSync(home, 0o700);
      }
    },
  );
}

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
      assert.equal(result.kind, "failed");
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
