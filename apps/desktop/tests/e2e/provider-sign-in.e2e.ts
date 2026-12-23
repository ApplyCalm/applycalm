// The sign-in and sign-out of a provider's own tool, on stand-ins that call no vendor and open no
// page. The links ApplyCalm would open in the person's browser go to a file.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { CliProvider } from "../../../../packages/harness-bridge/src/cli/provider.ts";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-sign-in");
mkdirSync(shots, { recursive: true });

/** A computer with one provider's tool, which nobody signed in to. */
function signedOut(name: string, tool: CliProvider, command: string = tool) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, tool, command);
  writeFileSync(join(bin, `${tool}-signed-out`), "");
  return { folder, bin };
}

const openedLinks = (folder: string) => {
  const file = join(folder, "opened-links");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
};

const runs = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/** Whether the sign-in's program and the helper it started still run. */
function signInRuns(bin: string) {
  const pids: unknown = JSON.parse(readFileSync(join(bin, "sign-in-pids"), "utf8"));
  assert.ok(Array.isArray(pids) && pids.length === 2);
  return pids.some((pid: unknown) => typeof pid === "number" && runs(pid));
}

async function openProvider(page: Page, provider: CliProvider) {
  await setPageSize(page, { width: 1280, height: 800 });
  await page.goto(`applycalm://app/index.html#settings/${provider}`);
  const detail = detailOf(page);
  const account = detail.locator("[data-part=cli-account]");
  await shown(account);
  return { detail, account };
}

const buttons = (say: Say) => ({
  signIn: { name: say("settings.providers.signIn"), exact: true },
  signOut: { name: say("settings.providers.signOut"), exact: true },
  cancel: { name: say("settings.providers.cancelSignIn"), exact: true },
  open: { name: say("settings.providers.openSignIn"), exact: true },
  copy: { name: say("settings.providers.copySignInLink"), exact: true },
});

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const names = buttons(say);

  void test(`a person signs in to a tool and out of it in ${language}`, LIMIT, async () => {
    const { folder, bin } = signedOut(`tool-sign-in-${language}`, "grok");
    const appearance = language === "en" ? "light" : "dark";
    const app = await startApp(folder, { language, appearance });
    const { page } = app;
    const name = "Grok Build";
    try {
      const { detail, account } = await openProvider(page, "grok");
      await shown(account.getByText(say("settings.providers.tool.signedOut", { name })));
      await attachmentShot(page, join(shots, `${language}-signed-out.png`));
      await account.getByRole("button", names.signIn).click();
      const waiting = say("settings.providers.tool.waiting", {
        site: "\u2068accounts.x.ai\u2069",
      });
      await shown(account.getByText(waiting));
      await shown(account.getByText("ABCD-1234", { exact: true }));
      await attachmentShot(page, join(shots, `${language}-waiting.png`));
      const copyCode = say("settings.providers.tool.copyCode");
      await account.getByRole("button", { name: copyCode, exact: true }).click();
      await shown(account.getByRole("button", { name: say("pack.copied"), exact: true }));
      assert.equal(readFileSync(join(folder, "copied"), "utf8"), "ABCD-1234");
      // Grok Build opened the page itself, so ApplyCalm opens it only on the person's press.
      assert.deepEqual(openedLinks(folder), []);
      await account.getByRole("button", names.open).click();
      assert.equal(signInRuns(bin), true);
      await account.getByRole("button", names.cancel).click();
      await shown(account.getByText(say("settings.providers.signInCancelled")));
      assert.equal(signInRuns(bin), false);
      assert.deepEqual(openedLinks(folder), ["https://accounts.x.ai/oauth2/device"]);
      // The focus went to the words when Cancel left, so the next Tab stop is Sign in.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await shown(account.getByText("ABCD-1234", { exact: true }));
      writeFileSync(join(bin, "let-in"), "");
      await shown(account.getByText(say("settings.providers.tool.signedInDone", { name })));
      await shown(detail.locator("[data-part=cli-model]"));
      await shown(detail.getByText(say("settings.providers.cli.chooseModel"), { exact: true }));
      await attachmentShot(page, join(shots, `${language}-signed-in.png`));
      await account.getByRole("button", names.signOut).click();
      const dialog = page.getByRole("alertdialog");
      await shown(dialog.getByText(say("settings.providers.tool.signOutHelp", { name })));
      await attachmentShot(page, join(shots, `${language}-sign-out.png`));
      await dialog.getByRole("button", names.signOut).click();
      await shown(account.getByText(say("settings.providers.tool.signedOut", { name })));
      assert.equal(await detail.locator("[data-part=cli-model]").count(), 0);
    } finally {
      await app.close();
    }
  });

  void test(`the agent menu signs a person in where they pick in ${language}`, LIMIT, async () => {
    const { folder, bin } = signedOut(`menu-sign-in-${language}`, "kiro", "kiro-cli");
    const appearance = language === "en" ? "dark" : "light";
    const app = await startApp(folder, { language, appearance, cliModel: "kiro/auto" });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await send(page, say, "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      const popup = page.locator("[data-part=agent-popup]");
      await popup.getByRole("button", { name: "Kiro", exact: true }).click();
      const block = popup.locator("[data-part=tool-sign-in]");
      await shown(block.getByText(say("settings.providers.tool.signedOut", { name: "Kiro" })));
      await block.getByRole("button", names.signIn).click();
      const site = "\u2068app.kiro.dev\u2069";
      await shown(block.getByText(say("settings.providers.tool.waiting", { site })));
      await attachmentShot(page, join(shots, `${language}-menu.png`));
      writeFileSync(join(bin, "let-in"), "");
      // The saved model is listed all along, so only the block's leaving shows the new answer.
      await shown(popup.filter({ hasNot: page.locator("[data-part=tool-sign-in]") }));
      await shown(popup.getByRole("option").first());
    } finally {
      await app.close();
    }
  });

  void test(`a finished sign-in that lists no models says so in ${language}`, LIMIT, async () => {
    const { folder, bin } = signedOut(`unconfirmed-${language}`, "grok");
    writeFileSync(join(bin, "models"), "");
    const appearance = language === "en" ? "dark" : "light";
    const app = await startApp(folder, { language, appearance, cliModel: "grok/grok-one" });
    const { page } = app;
    const unconfirmed = say("settings.providers.tool.unconfirmed", { name: "Grok Build" });
    try {
      const { detail, account } = await openProvider(page, "grok");
      writeFileSync(join(bin, "let-in"), "");
      await account.getByRole("button", names.signIn).click();
      await shown(account.getByText(unconfirmed));
      await shown(account.getByRole("button", names.signIn));
      // The Account row says why there is no model, so the Model row offers only another check.
      const model = detail.getByRole("group", { name: say("settings.providers.modelRow") });
      const again = { name: say("settings.providers.openCode.retry"), exact: true };
      await shown(model.getByRole("button", again));
      const failed = say("settings.providers.cli.failed", { name: "Grok Build" });
      assert.equal(await model.getByText(failed).count(), 0);
      await attachmentShot(page, join(shots, `${language}-unconfirmed.png`));
      // A retry the person cancels leaves the tool as it was, with Sign in still there.
      await account.getByRole("button", names.signIn).click();
      await account.getByRole("button", names.cancel).click();
      await shown(account.getByText(unconfirmed));
      await shown(account.getByRole("button", names.signIn));
      // So does one the tool refuses.
      writeFileSync(join(bin, "refuse-sign-in"), "");
      await account.getByRole("button", names.signIn).click();
      await shown(account.getByText(say("settings.providers.tool.failed", { name: "Grok Build" })));
      await shown(account.getByRole("button", names.signIn));
      rmSync(join(bin, "refuse-sign-in"));
      writeFileSync(join(bin, "let-in"), "");
      await account.getByRole("button", names.signIn).click();
      await shown(account.getByText(unconfirmed));
      await page.goto("applycalm://app/index.html#workspace");
      await send(page, say, "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      const popup = page.locator("[data-part=agent-popup]");
      await popup.getByRole("button", { name: "Grok Build", exact: true }).click();
      const block = popup.locator("[data-part=tool-sign-in]");
      await shown(block.getByText(unconfirmed));
      await attachmentShot(page, join(shots, `${language}-menu-unconfirmed.png`));
      rmSync(join(bin, "models"));
      writeFileSync(join(bin, "let-in"), "");
      await block.getByRole("button", names.signIn).click();
      await shown(popup.getByRole("option").filter({ hasText: "grok-two" }));
    } finally {
      await app.close();
    }
  });

  void test(`Claude Code signs in the way the person picks in ${language}`, LIMIT, async () => {
    const { folder, bin } = signedOut(`claude-sign-in-${language}`, "claude");
    writeFileSync(join(folder, "no-browser"), "");
    const app = await startApp(folder, { language, appearance: "light" });
    const { page } = app;
    try {
      const { account } = await openProvider(page, "claude");
      await account.locator("[data-part=claude-method]").click();
      await page
        .getByRole("option", { name: say("settings.providers.tool.methods.console") })
        .click();
      await account.getByRole("button", names.signIn).click();
      // ApplyCalm opens Claude Code's page, and says so when this computer has no browser for it.
      await shown(account.getByText(say("settings.providers.signInPageNotOpened")));
      // The words above ask the person to copy the link, so the button says it in words.
      const copy = account.getByRole("button", names.copy).getByText(names.copy.name);
      await shown(copy);
      // Three buttons with words leave no room beside the words, so they stand under them.
      const line = await account.getByRole("alert").boundingBox();
      const under = await copy.boundingBox();
      assert.ok(line && under && under.y >= line.y + line.height);
      await attachmentShot(page, join(shots, `${language}-no-browser.png`));
      rmSync(join(folder, "no-browser"));
      await account.getByRole("button", names.open).click();
      const notOpened = say("settings.providers.signInPageNotOpened");
      await shown(account.filter({ hasNotText: notOpened }));
      assert.equal(await copy.count(), 0);
      await shown(account.getByRole("button", names.copy));
      const [link = ""] = openedLinks(folder);
      assert.match(link, /^https:\/\/claude\.com\/.*localhost/u);
      assert.match(readFileSync(join(bin, "calls"), "utf8"), /"auth","login","--console"/u);
      await account.getByRole("button", names.cancel).click();
      await shown(account.getByText(say("settings.providers.signInCancelled")));
      writeFileSync(join(bin, "refuse-sign-in"), "");
      await account.getByRole("button", names.signIn).click();
      const failed = say("settings.providers.tool.failed", { name: "Claude Code" });
      await shown(account.getByText(failed));
      await attachmentShot(page, join(shots, `${language}-failed.png`));
    } finally {
      await app.close();
    }
  });
}

void test(
  "quitting during a sign-in ends it and leaves no page address behind",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { folder } = signedOut("quit-sign-in", "claude");
    const left = () =>
      readdirSync(join(folder, "runs")).filter((name) => name.startsWith("sign-in-"));
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      const { account } = await openProvider(app.page, "claude");
      await account.getByRole("button", buttons(say).signIn).click();
      const site = "\u2068claude.com\u2069";
      await shown(account.getByText(say("settings.providers.tool.waiting", { site })));
      assert.equal(left().length, 1);
    } finally {
      await app.close();
    }
    assert.deepEqual(left(), []);
  },
);
