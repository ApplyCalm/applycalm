import assert from "node:assert/strict";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";
import { detailOf } from "./provider-steps.ts";

const neverInFront = watchFront();
const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));

async function keyForm(name: string, language: "en" | "ar") {
  const data = freshFolder(`key-check-${name}`);
  const home = freshFolder(`key-home-${name}`);
  const link = join(data, "default");
  symlinkSync(home, link, "dir");
  const app = await startApp(
    data,
    { language, appearance: "light", codexPath },
    { CODEX_HOME: link },
  );
  const { page } = app;
  const say = messagesOf(language);
  try {
    await page.goto("applycalm://app/index.html#settings/codex");
    const status = detailOf(page).locator("[data-part=status]");
    const button = status.getByRole("button", {
      name: say("settings.providers.signIn"),
      exact: true,
    });
    await shown(button);
    await status.locator("[data-part=codex-sign-in-method]").click();
    await page.getByRole("option", { name: say("settings.providers.methodApiKey") }).click();
    await button.click();
    const field = status.getByLabel(say("settings.providers.apiKeyLabel"));
    await shown(field);
    await field.fill("made-up-key-0001");
    return { app, data, home, link, field, status, say };
  } catch (error) {
    await app.close();
    throw error;
  }
}

for (const problem of ["missing", "wrong-home"] as const) {
  void test(`no billing warning when the key never reached Codex: ${problem}`, LIMIT, async () => {
    const { app, home, link, field, status, say } = await keyForm(
      problem,
      problem === "missing" ? "en" : "ar",
    );
    try {
      writeFileSync(join(home, "watch-login"), "");
      if (problem === "missing") unlinkSync(link);
      else writeFileSync(join(home, problem), "");
      await field.press("Enter");
      await shown(status.getByRole("alert").first());
      if (problem === "wrong-home") assert.ok(existsSync(join(home, "initialized")));
      assert.equal(existsSync(join(home, "login-request")), false);
      assert.equal(await status.getByText(say("settings.providers.keyMayBill")).count(), 0);
      await shown(status.getByText(say("settings.providers.signInFailed")));
    } finally {
      await app.close();
    }
  });
}

void test("cancelling a retry keeps the billing warning for the active key", LIMIT, async () => {
  const { app, home, field, status, say } = await keyForm("retry", "en");
  const cancel = status.getByRole("button", { name: say("settings.providers.cancelSignIn") });
  const change = status.getByRole("button", { name: say("settings.providers.changeAccount") });
  const warning = status.getByText(say("settings.providers.keyUnconfirmed"));
  try {
    writeFileSync(join(home, "hold-reply"), "");
    await field.press("Enter");
    await waitForCue(home, "test-login", STEP_MS);
    await cancel.click();
    await shown(warning);
    await change.click();
    await shown(field);
    await field.fill("made-up-second-key");
    writeFileSync(join(home, "watch-login"), "");
    writeFileSync(join(home, "hold-init"), "");
    await field.press("Enter");
    await waitForCue(home, "initializing", STEP_MS);
    unlinkSync(join(home, "hold-init"));
    await cancel.click();
    await shown(change);
    assert.equal(existsSync(join(home, "login-request")), false);
    assert.equal(await warning.count(), 1);
  } finally {
    await app.close();
  }
});

void test("Quit stops the account check after Codex saves the key", LIMIT, async () => {
  const { app, data, home, field } = await keyForm("quit", "en");
  const hold = join(home, "before-read");
  try {
    writeFileSync(hold, "");
    await field.press("Enter");
    await waitForCue(home, "reading", STEP_MS);
    assert.equal(readFileSync(join(home, "test-login"), "utf8"), "apiKey");
  } finally {
    try {
      await app.close();
      assert.deepEqual(readdirSync(join(data, "runs")), []);
    } finally {
      rmSync(hold, { force: true });
    }
  }
});

void test("Quit waits for a slow Codex check started by opening Settings", LIMIT, async () => {
  const data = freshFolder("settings-quit");
  const home = freshFolder("settings-home");
  const hold = join(home, "before-read");
  writeFileSync(hold, "");
  writeFileSync(join(home, "slow-stop"), "");
  const app = await startApp(
    data,
    { language: "en", appearance: "light", codexPath },
    { CODEX_HOME: home },
  );
  try {
    await app.page.goto("applycalm://app/index.html#settings/codex");
    await waitForCue(home, "reading", STEP_MS);
  } finally {
    try {
      await app.close();
      assert.deepEqual(readdirSync(join(data, "runs")), []);
      assert.ok(existsSync(join(home, "stopping")));
    } finally {
      rmSync(hold, { force: true });
    }
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
