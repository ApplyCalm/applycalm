// The four providers whose own command line tool ApplyCalm runs, on stand-ins that call no AI.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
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
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/cli-picker");
mkdirSync(shots, { recursive: true });
const link = "https://sample.example/jobs/7";

/** A computer with all four tools, where nobody signed in to Kiro. */
function connected(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "antigravity", "agy");
  plantCli(bin, "grok");
  plantCli(bin, "kiro", "kiro-cli");
  writeFileSync(join(bin, "kiro-signed-out"), "");
  return folder;
}

for (const language of ["en", "ar"] as const) {
  void test(`every installed tool's models are in the picker in ${language}`, LIMIT, async () => {
    const folder = connected("cli-picker-" + language);
    const say = messagesOf(language);
    const appearance = language === "en" ? "dark" : "light";
    const app = await startApp(folder, { language, appearance, cliModel: "claude/opus" });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(page.getByText(say("start.named")));
      await attachmentShot(page, join(shots, language + "-new.png"));
      await send(page, say, link);
      const trigger = page.locator("[data-part=agent-picker]");
      await shown(trigger.filter({ hasText: "Claude Code" }));
      await trigger.click();
      const popup = page.locator("[data-part=agent-popup]");
      const options = popup.getByRole("option");
      await shown(options.filter({ hasText: "Opus" }));
      await shown(options.filter({ hasText: "grok-two" }));
      // The button names the model as the list does, and the foot names every company in the list.
      await shown(trigger.locator('bdi[dir="ltr"]').filter({ hasText: "Opus" }));
      const listed = ["Anthropic", "Google", "xAI"];
      const vendors = new Intl.ListFormat(language, { type: "disjunction" }).format(listed);
      await shown(popup.getByText(say("settings.providers.cli.sharingAny", { vendors })));
      await shown(popup.getByText(say("settings.providers.cli.notReady", { name: "Kiro" })));
      await attachmentShot(page, join(shots, language + "-all.png"));
      await popup.getByRole("button", { name: "Kiro", exact: true }).click();
      await shown(popup.getByText(say("settings.providers.cli.signIn", { name: "Kiro" })));
      await shown(popup.getByText("kiro-cli login", { exact: true }));
      await shown(popup.getByRole("button", { name: say("pack.copy"), exact: true }));
      // Nothing in this tab can be picked, so the foot still speaks of the agent in use.
      const words = { name: "Claude Code", vendor: "Anthropic" };
      await shown(popup.getByText(say("settings.providers.cli.sharing", words)));
      await attachmentShot(page, join(shots, language + "-signed-out.png"));
      await popup.getByRole("button", { name: "Grok Build", exact: true }).click();
      await options.filter({ hasText: "grok-two" }).click();
      await shown(trigger.filter({ hasText: "Grok Build" }));
      const agent = await page.evaluate(
        async (id) => (await window.applycalm.getJob(id)).agent,
        shownId(page),
      );
      assert.equal(agent.cli, "grok");
      assert.equal(agent.model, "grok/grok-two");
    } finally {
      await app.close();
    }
  });

  void test(`Settings makes a tool's model the default in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await startApp(connected("cli-settings-" + language), {
      language,
      appearance: "light",
    });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#settings/antigravity");
      const detail = page.locator("[data-part=provider-detail]");
      const picker = detail.locator("[data-part=cli-model]");
      await shown(picker);
      await picker.click();
      await page.getByRole("option", { name: "two", exact: true }).click();
      await attachmentShot(page, join(shots, language + "-settings.png"));
      const use = say("settings.providers.useForApplications");
      await detail.getByRole("button", { name: use }).click();
      await shown(detail.getByText(say("settings.providers.openCode.active")));
      const saved = await page.evaluate(
        async () => (await window.applycalm.getSettings()).settings.cliModel,
      );
      assert.equal(saved, "antigravity/two");
      await page.goto("applycalm://app/index.html#workspace");
      const words = { name: "Antigravity", vendor: "Google" };
      await shown(page.getByText(say("training.cli", words)));
      await shown(page.getByPlaceholder(say("start.askLink")));
      await attachmentShot(page, join(shots, language + "-link-only.png"));
    } finally {
      await app.close();
    }
  });
}
