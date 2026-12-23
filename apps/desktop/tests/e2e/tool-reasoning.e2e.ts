// The reasoning level of Claude Code, Antigravity and OpenCode, in the agent picker and in Settings,
// on stand-ins that call no AI.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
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
import { send, shownId, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { shownWhen } from "./shown.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/tool-reasoning");
mkdirSync(shots, { recursive: true });
const link = "https://sample.example/jobs/7";
// The runs start the stand-ins, and not the harness the other tests script.
const RUNS_TOOLS = { APPLYCALM_FAKE_HARNESS: "" } as const;
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;

/** A computer with Claude Code, Antigravity and OpenCode. */
function connected(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  writeFileSync(join(bin, "calls"), "");
  plantCli(bin, "claude");
  plantCli(bin, "antigravity", "agy");
  return { folder, bin };
}

const agentOf = (page: Page) =>
  page.evaluate(async (id) => (await window.applycalm.getJob(id)).agent, shownId(page));

const savedLevel = (page: Page) =>
  page.evaluate(async () => {
    const { cliModel, cliEffort, openCode } = (await window.applycalm.getSettings()).settings;
    return { model: cliModel ?? openCode?.model, effort: cliEffort ?? openCode?.effort };
  });

function partsOf(page: Page, say: Say) {
  const popup = page.locator("[data-part=agent-popup]");
  const column = popup.locator("[data-part=agent-efforts]");
  return {
    trigger: page.locator("[data-part=agent-picker]"),
    popup,
    column,
    model: (name: string) =>
      popup.getByRole("option").filter({ has: page.getByText(name, { exact: true }) }),
    level: (name: string, checked?: boolean) =>
      column.getByRole("radio", {
        name,
        exact: true,
        ...(checked === undefined ? {} : { checked }),
      }),
    own: say("settings.providers.effortToolDefault"),
  };
}

for (const [language, appearance] of LOOKS) {
  void test(`one application gets a level of its tool's model in ${language}`, LIMIT, async () => {
    const { folder, bin } = connected("tool-reasoning-" + language);
    const say = messagesOf(language);
    const [low, high] = [
      say("settings.providers.effort.low"),
      say("settings.providers.effort.high"),
    ];
    const saved = { cliModel: "claude/opus", cliEffort: "high", directInPicker: true } as const;
    const app = await startApp(folder, { language, appearance, ...saved }, RUNS_TOOLS);
    const { page } = app;
    const { trigger, column, model, level, own } = partsOf(page, say);
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await send(page, say, link);
      await shown(trigger.filter({ hasText: high }));
      const calls = () => readFileSync(join(bin, "calls"), "utf8");
      await until("Claude Code at the saved level", () =>
        calls().includes('"--model","opus","--effort","high"]') ? true : undefined,
      );
      // The stand-in's turn waits for more words, as Claude Code's does.
      await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
      await shown(stopNote(page, say));

      // The shortcut opens the picker on the level in use.
      await page.keyboard.press("ControlOrMeta+Shift+e");
      await shown(level(high, true));
      await shownWhen(page, () => document.activeElement?.getAttribute("aria-checked") === "true");
      assert.equal(await level(own).count(), 1);
      assert.equal(await level(say("settings.providers.effort.medium")).count(), 0);
      await shown(model("two"));
      await attachmentShot(page, join(shots, `${language}-claude.png`));
      await level(low).click();
      await shown(level(low, true));
      assert.equal((await agentOf(page)).effort, "low");
      assert.equal((await savedLevel(page)).effort, "high");

      // A model that takes no level says so, and the level of the model before goes with it.
      await model("Haiku").click();
      await shown(column.getByText(say("composer.noEffort")));
      assert.equal((await agentOf(page)).effort, null);

      await model("two").click();
      await shown(level(own, true));
      // The focus goes on to the levels, as it does for Codex.
      await shownWhen(page, () => document.activeElement?.getAttribute("aria-checked") === "true");
      await level(high).click();
      await shown(level(high, true));
      const { model: picked, effort } = await agentOf(page);
      assert.deepEqual([picked, effort], ["antigravity/two", "high"]);
      await attachmentShot(page, join(shots, `${language}-antigravity.png`));

      await model("openai/sample").click();
      await level(low).click();
      await shown(level(low, true));
      const direct = await agentOf(page);
      assert.deepEqual([direct.model, direct.effort], ["openai/sample", "low"]);
    } finally {
      await app.close();
    }
  });

  void test(`Settings saves the level of a tool's model in ${language}`, LIMIT, async () => {
    const { folder } = connected("tool-reasoning-settings-" + language);
    const say = messagesOf(language);
    const high = say("settings.providers.effort.high");
    const app = await startApp(folder, { language, appearance, cliModel: "claude/opus" });
    const { page } = app;
    const detail = page.locator("[data-part=provider-detail]");
    const choose = async (part: string, name: string) => {
      await detail.locator(`[data-part=${part}]`).click();
      await page.getByRole("option").getByText(name, { exact: true }).click();
      await shown(detail.locator(`[data-part=${part}]`).filter({ hasText: name }));
    };
    // Scrolled past the row that names a folder of this computer.
    const settingsShot = async (name: string) => {
      await detail.evaluate((element) => element.scrollIntoView({ block: "end" }));
      await attachmentShot(page, join(shots, `${language}-settings-${name}.png`));
    };
    const use = detail.getByRole("button", { name: say("settings.providers.useForApplications") });
    try {
      await setPageSize(page, { width: 1280, height: 650 });
      await page.goto("applycalm://app/index.html#settings/claude");
      await shown(detail.locator("[data-part=cli-effort]"));
      await choose("cli-effort", high);
      assert.deepEqual(await savedLevel(page), { model: "claude/opus", effort: "high" });
      await settingsShot("claude");

      await page.goto("applycalm://app/index.html#settings/antigravity");
      await choose("cli-model", "one");
      assert.equal(await detail.locator("[data-part=cli-effort]").count(), 0);
      await choose("cli-model", "two");
      await choose("cli-effort", high);
      await settingsShot("antigravity");
      // Nothing is saved before the person says to use the model.
      assert.deepEqual(await savedLevel(page), { model: "claude/opus", effort: "high" });
      await use.click();
      await shown(detail.getByText(say("settings.providers.openCode.active")));
      assert.deepEqual(await savedLevel(page), { model: "antigravity/two", effort: "high" });

      await page.goto("applycalm://app/index.html#settings/opencode");
      await choose("opencode-source", say("settings.providers.openCode.direct"));
      await choose("opencode-model", "OpenAI / Sample");
      await choose("opencode-effort", high);
      await use.click();
      await shown(detail.getByText(say("settings.providers.openCode.active")));
      assert.deepEqual(await savedLevel(page), { model: "openai/sample", effort: "high" });
    } finally {
      await app.close();
    }
  });

  void test(
    `a level its model lost ends the run and says how to change it in ${language}`,
    LIMIT,
    async () => {
      const { folder } = connected("tool-reasoning-lost-" + language);
      const say = messagesOf(language);
      const name = "Antigravity";
      const lost = { cliModel: "antigravity/two", cliEffort: "max" };
      const app = await startApp(folder, { language, appearance, ...lost }, RUNS_TOOLS);
      const { page } = app;
      const { popup, level, own } = partsOf(page, say);
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await send(page, say, link);
        await shown(page.getByText(say("run.ended.effort", { name })));
        await attachmentShot(page, join(shots, `${language}-lost.png`));
        await page.keyboard.press("ControlOrMeta+Shift+e");
        await shown(popup.getByText(say("settings.providers.effortRetired")));
        await level(own).click();
        await shown(level(own, true));
        assert.equal((await agentOf(page)).effort, null);
      } finally {
        await app.close();
      }
    },
  );
}

void test("Settings saves no level a new list of OpenCode left out", LIMIT, async () => {
  const { folder, bin } = connected("tool-reasoning-retired");
  const say = messagesOf("en");
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const { page } = app;
  const detail = page.locator("[data-part=provider-detail]");
  const choose = async (part: string, name: string) => {
    await detail.locator(`[data-part=${part}]`).click();
    await page.getByRole("option").getByText(name, { exact: true }).click();
  };
  const use = detail.getByRole("button", { name: say("settings.providers.useForApplications") });
  try {
    await page.goto("applycalm://app/index.html#settings/opencode");
    await choose("opencode-source", say("settings.providers.openCode.direct"));
    await choose("opencode-model", "OpenAI / Sample");
    await choose("opencode-effort", say("settings.providers.effort.high"));
    assert.ok(await use.isEnabled());
    writeFileSync(join(bin, "high-retired"), "");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await shown(detail.getByText(say("settings.providers.effortRetired")));
    assert.ok(await use.isDisabled());
    await choose("opencode-effort", say("settings.providers.effort.low"));
    await use.click();
    await shown(detail.getByText(say("settings.providers.openCode.active")));
    assert.deepEqual(await savedLevel(page), { model: "openai/sample", effort: "low" });
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
