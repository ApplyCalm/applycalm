import assert from "node:assert/strict";
import { realpathSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { KEY_CODEX } from "../key-codex-program.ts";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-retry");
mkdirSync(shots, { recursive: true });
const link = "https://sample.example/jobs/7";
const alternate = "mistral/example";
const openCode = { source: "direct", model: "openai/sample" } as const;

void test("a slow Pi check leaves disconnected OpenCode models explained", LIMIT, async () => {
  const folder = freshFolder("checking-pi");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "mistral"), "");
  writeFileSync(plantPi(bin) + ".ts.stall", "");
  const app = await startApp(
    folder,
    { language: "en", appearance: "light", openCode, piInPicker: true },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(menu.getByRole("option").filter({ hasText: alternate }));
    await shown(menu.getByText(say("composer.checkingModels")));
    assert.equal(await menu.getByText(say("settings.providers.openCode.unavailable")).count(), 1);
  } finally {
    await app.close();
  }
});

void test(
  "visiting Settings keeps unsupported Codex traits off the job button",
  LIMIT,
  async () => {
    const home = realpathSync(freshFolder("plain-home"));
    writeFileSync(join(home, "test-login"), "apiKey");
    writeFileSync(join(home, "plain-model"), "");
    const app = await startApp(
      freshFolder("plain-job"),
      {
        language: "en",
        appearance: "light",
        codexPath: KEY_CODEX,
        codexEffort: "high",
        codexServiceTier: "priority",
      },
      { CODEX_HOME: home },
    );
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, link);
      const id = shownId(page);
      const trigger = page.locator("[data-part=agent-picker]");
      await shown(trigger.getByText(say("settings.providers.effort.high")));
      await trigger.click();
      const menu = page.locator("[data-part=agent-popup]");
      await menu.getByRole("option").filter({ hasText: "Plain" }).click();
      await shown(trigger.getByText("plain", { exact: true }));
      await page.keyboard.press("Escape");
      const traits = () =>
        trigger
          .getByText(say("settings.providers.effort.high"))
          .or(trigger.locator("svg.lucide-zap"))
          .count();
      assert.equal(await traits(), 0);
      await page.goto("applycalm://app/index.html#settings/pi");
      await shown(page.locator("[data-part=provider-detail]"));
      await page.goto("applycalm://app/index.html#workspace/" + id);
      await shown(trigger.getByText("plain", { exact: true }));
      assert.equal(await traits(), 0);
    } finally {
      await app.close();
    }
  },
);

async function rejectedPi(page: Page, id: string, folder: string) {
  const accepted = await page.evaluate(
    (application) =>
      window.applycalm.pickJobAgent({ application, pi: true, model: "openai/sample" }),
    id,
  );
  assert.equal(accepted, false);
  const log = join(freshFolder("stale-pi-log"), "errors.log");
  renameSync(join(folder, "logs", "errors.log"), log);
  assert.match(readFileSync(log, "utf8"), /Unknown Pi model/);
}

void test("a malformed Pi refresh revokes choices from a previous read", LIMIT, async () => {
  const folder = freshFolder("warm-malformed");
  const program = plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(
    folder,
    { language: "en", appearance: "light", piInPicker: true },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  try {
    await send(page, messagesOf("en"), link);
    const models = await page.evaluate(() => window.applycalm.getPiModels());
    assert.ok(models.some(({ id }) => id === openCode.model));
    writeFileSync(program + ".ts.invalid", "");
    await assert.rejects(page.evaluate(() => window.applycalm.getPiModels()));
    await rejectedPi(page, shownId(page), folder);
  } finally {
    await app.close();
  }
});

async function connected(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  writeFileSync(join(bin, "mistral"), "");
  const app = await startApp(folder, { language: "ar", appearance: "light", openCode });
  const { page } = app;
  const menu = page.locator("[data-part=agent-popup]");
  const trigger = page.locator("[data-part=agent-picker]");
  const choice = menu.getByRole("option").filter({ hasText: alternate });
  return { folder, bin, app, page, menu, trigger, choice };
}

{
  const say = messagesOf("ar");
  void test("a saved OpenCode default needs a fresh connection in ar", LIMIT, async () => {
    const { app, folder, page, bin, trigger, menu, choice } = await connected("saved-default-ar");
    try {
      await send(page, say, link);
      await trigger.click();
      await choice.click();
      await shown(trigger.filter({ hasText: alternate }));
      const program = join(bin, "opencode");
      const removed = join(bin, "removed");
      renameSync(program, removed);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(menu.getByText(say("settings.providers.openCode.failed")));
      const original = menu.getByRole("option").filter({ hasText: openCode.model });
      await shown(original);
      await attachmentShot(page, join(shots, "ar-failed-default.png"));
      const disabled = await original.isDisabled();
      const result = await page.evaluate(
        async ({ application, model }) => {
          const accepted = await window.applycalm.pickJobAgent({
            application,
            openCode: true,
            model,
          });
          return { accepted, selected: (await window.applycalm.getJob(application)).agent.model };
        },
        { application: shownId(page), model: openCode.model },
      );
      assert.deepEqual(
        { disabled, ...result },
        { disabled: true, accepted: false, selected: alternate },
      );
      const log = join(freshFolder("expected-default-ar"), "errors.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model/);
      renameSync(removed, program);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await shown(menu.getByText(say("settings.providers.openCode.failed")), { state: "hidden" });
      await original.click();
      await shown(trigger.filter({ hasText: openCode.model }));
      assert.equal(
        await page.evaluate(
          async (id) => (await window.applycalm.getJob(id)).agent.model,
          shownId(page),
        ),
        openCode.model,
      );
    } finally {
      await app.close();
    }
  });

  void test("a rejected OpenCode choice can be picked again in ar", LIMIT, async () => {
    const { app, folder, page, bin, trigger, menu, choice } = await connected("retry-ar");
    try {
      await send(page, say, link);
      await trigger.click();
      await shown(choice);
      const favorites = menu.getByRole("button", { name: say("composer.favorites"), exact: true });
      await favorites.click();
      await menu.getByRole("combobox").fill("mistral");
      await shown(choice);
      const connection = join(bin, "mistral");
      renameSync(connection, join(bin, "removed"));
      await page.evaluate(() => window.applycalm.getOpenCodeModels("direct"));
      await choice.click();
      await shown(page.locator("[data-part=error-notice]"));
      const id = shownId(page);
      const selected = () =>
        page.evaluate(async (key) => (await window.applycalm.getJob(key)).agent.model, id);
      assert.equal(await selected(), openCode.model);
      const log = join(freshFolder("expected-ar"), "errors.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model/);
      assert.equal(await favorites.getAttribute("aria-pressed"), "true");
      assert.equal(await menu.getByRole("combobox").inputValue(), "mistral");
      renameSync(join(bin, "removed"), connection);
      await page.evaluate(() => window.applycalm.getOpenCodeModels("direct"));
      await choice.click();
      await shown(trigger.filter({ hasText: alternate }), { timeout: 4000 });
      assert.equal(await selected(), alternate);
    } finally {
      await app.close();
    }
  });

  void test(
    "a refreshing OpenCode list keeps old choices visible and disabled, and a direct pick of one is refused, in ar",
    LIMIT,
    async () => {
      const { app, folder, page, bin, trigger, menu, choice } = await connected("reread-ar");
      try {
        await send(page, say, link);
        await trigger.click();
        await shown(choice);
        assert.ok(await choice.isEnabled());
        writeFileSync(join(bin, "stall"), "");
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await shown(menu.getByText(say("composer.checkingModels")));
        await attachmentShot(page, join(shots, "ar-refresh.png"));
        assert.ok(await choice.isDisabled());
        assert.equal(
          await menu.getByText(say("settings.providers.openCode.unavailable")).count(),
          0,
        );
        const agent = await page.evaluate(
          async ({ application, model }) => {
            await window.applycalm.pickJobAgent({ application, openCode: true, model });
            return (await window.applycalm.getJob(application)).agent;
          },
          { application: shownId(page), model: alternate },
        );
        assert.equal(agent.model, openCode.model);
        const log = join(freshFolder("expected-check"), "errors.log");
        renameSync(join(folder, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model/);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a Pi check in Settings refreshes a previously open job's menu in en",
  LIMIT,
  async () => {
    const folder = freshFolder("changed-pi-en");
    const bin = join(providerRootOf(folder), "bin");
    const program = plantPi(bin);
    const say = messagesOf("en");
    const app = await startApp(
      folder,
      { language: "en", appearance: "light", piInPicker: true },
      { OPENAI_API_KEY: "synthetic" },
    );
    const { page } = app;
    try {
      await send(page, say, link);
      const id = shownId(page);
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      const menu = page.locator("[data-part=agent-popup]");
      const option = menu.getByRole("option").filter({ hasText: "openai/sample" });
      await shown(option);
      renameSync(program, program + ".moved");
      await menu.getByRole("button", { name: say("composer.manageProviders") }).click();
      await shown(page.locator("[data-part=provider-detail]"));
      await page.goto("applycalm://app/index.html#settings/pi");
      await shown(
        page
          .locator("[data-part=provider-detail]")
          .getByText(say("settings.providers.state.missing"), { exact: true }),
      );
      await page.keyboard.press("Escape");
      // Settings has an agent picker of its own until it is gone.
      await shown(page.locator("[data-part=provider-detail]"), { state: "hidden" });
      await shown(trigger);
      assert.equal(await trigger.evaluate((node) => document.activeElement === node), true);
      await trigger.click();
      await menu.getByRole("button", { name: "Pi", exact: true }).click();
      await shown(menu.getByText(say("settings.providers.pi.failed")), { timeout: 4000 });
      assert.equal(await option.count(), 0);
      await rejectedPi(page, id, folder);
    } finally {
      await app.close();
    }
  },
);
