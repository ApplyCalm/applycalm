import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { addToMenu, runsRow } from "./agent-menu.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-access");
mkdirSync(shots, { recursive: true });
const cues = { OPENAI_API_KEY: "synthetic" } as const;
const model = "openai/sample";
const other = "mistral/example";
const trigger = (page: Page) => page.locator("[data-part=agent-picker]");
const popup = (page: Page) => page.locator("[data-part=agent-popup]");

function installed(name: string) {
  const folder = freshFolder(name);
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  plantPi(bin);
  writeFileSync(join(bin, "connected"), "");
  writeFileSync(join(bin, "mistral"), "");
  return folder;
}

async function enable(page: Page, say: Say, id: "pi" | "opencode", shot: string) {
  await page.goto("applycalm://app/index.html#settings/" + id);
  const detail = page.locator("[data-part=provider-detail]");
  if (id === "opencode") {
    await detail.locator("[data-part=opencode-source]").click();
    await page
      .getByRole("option")
      .filter({ hasText: say("settings.providers.openCode.direct") })
      .click();
  }
  await shown(detail.locator("[data-part=runs]"));
  await runsRow(page).evaluate((el) => el.scrollIntoView({ block: "end" }));
  await attachmentShot(page, join(shots, shot + "-setup.png"));
  await addToMenu(page, say);
  // The way on stands where the button was, in view.
  const link = await runsRow(page).getByRole("link").boundingBox();
  const height = await page.evaluate(() => window.innerHeight);
  assert.ok(link !== null && link.y > 0 && link.y + link.height <= height);
  const row = detail.locator("[data-part=keep-provider]");
  await shown(row.getByRole("button", { name: say("settings.providers.unkeep") }));
  await attachmentShot(page, join(shots, shot + "-kept.png"));
}

async function star(page: Page, say: Say, provider: string, value: string) {
  const menu = popup(page);
  await menu.getByRole("button", { name: provider, exact: true }).click();
  await menu.getByRole("button", { name: say("composer.favorite", { model: value }) }).click();
  await shown(menu.getByRole("button", { name: say("composer.unfavorite", { model: value }) }));
}

async function pickBoth(page: Page, say: Say, shot: string) {
  const picker = trigger(page);
  const menu = popup(page);
  await shown(picker.filter({ hasText: say("composer.ownCodex") }));
  await picker.click();
  const options = menu.getByRole("option");
  await shown(options.filter({ hasText: other }));
  await shown(options.filter({ hasText: model }));
  await shown(menu.getByText(say("composer.checkingModels")), { state: "hidden" });
  // All would offer both as well, so the list is that of the favourites, and both are starred.
  await shown(
    menu.getByRole("button", { name: say("composer.favorites"), exact: true, pressed: true }),
  );
  for (const starred of [other, model])
    await shown(menu.getByRole("button", { name: say("composer.unfavorite", { model: starred }) }));
  await attachmentShot(page, join(shots, shot + "-jobs.png"));
  await options.filter({ hasText: other }).click();
  await shown(picker.filter({ hasText: other }));
  const direct = await page.evaluate(
    async (id) => (await window.applycalm.getJob(id)).agent,
    shownId(page),
  );
  assert.equal(direct.openCode, true);
  assert.equal(direct.model, other);
  // The agent picked last starts new applications, so Settings hold it after each pick.
  const saved = () =>
    page.evaluate(async () => {
      const { piModel, openCode } = (await window.applycalm.getSettings()).settings;
      return { piModel, openCode: openCode?.model };
    });
  assert.deepEqual(await saved(), { piModel: undefined, openCode: other });
  await options.filter({ hasText: model }).click();
  await shown(picker.filter({ hasText: model }));
  const agent = await page.evaluate(
    async (id) => (await window.applycalm.getJob(id)).agent,
    shownId(page),
  );
  assert.equal(agent.pi, true);
  assert.equal(agent.model, model);
  assert.deepEqual(await saved(), { piModel: model, openCode: undefined });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const name = language + "-" + appearance;
  void test("Pi and OpenCode favourites survive a new default in " + name, LIMIT, async () => {
    const folder = installed("access-" + name);
    const say = messagesOf(language);
    const app = await startApp(folder, { language, appearance }, cues);
    const { page } = app;
    const size =
      appearance === "light" ? { width: 1280, height: 800 } : { width: 960, height: 640 };
    try {
      await setPageSize(page, size);
      await enable(page, say, "pi", name + "-pi");
      await enable(page, say, "opencode", name + "-direct");
      await page.goto("applycalm://app/index.html#workspace");
      await send(page, say, "https://sample.example/jobs/7");
      await shown(trigger(page).filter({ hasText: say("composer.ownCodex") }));
      await trigger(page).click();
      await star(page, say, "Pi", model);
      await star(page, say, "OpenCode", other);
      await page.evaluate(async () => {
        await window.applycalm.changeSettings({ piModel: "openai/sample" });
        await window.applycalm.chooseCodexAccount(null);
      });
    } finally {
      await app.close();
    }
    const again = await startApp(folder, undefined, cues);
    try {
      if (appearance === "dark") await setPageSize(again.page, size);
      await again.page.goto("applycalm://app/index.html#workspace");
      await send(again.page, say, "https://sample.example/jobs/8");
      await pickBoth(again.page, say, name);
    } finally {
      await again.close();
    }
  });
}

void test(
  "a kept Pi with no key explains what is missing and can be removed in ar",
  LIMIT,
  async () => {
    const folder = installed("access-no-key-ar");
    const say = messagesOf("ar");
    const app = await startApp(folder, { language: "ar", appearance: "light", piInPicker: true });
    const { page } = app;
    try {
      await send(page, say, "https://sample.example/jobs/7");
      await trigger(page).click();
      const menu = popup(page);
      await shown(menu.getByText(say("composer.checkingModels")), { state: "hidden" });
      assert.equal(await menu.getByText(say("settings.providers.pi.signIn")).count(), 0);
      await menu.getByRole("button", { name: "Pi", exact: true }).click();
      await shown(menu.getByText(say("composer.checkingModels")), { state: "hidden" });
      await shown(menu.getByText(say("settings.providers.pi.signIn")));
      assert.equal(await menu.getByText(say("settings.providers.pi.signIn")).count(), 1);
      assert.equal(await menu.getByText(say("picker.none")).count(), 0);
      await attachmentShot(page, join(shots, "ar-no-key.png"));
      await setPageSize(page, { width: 960, height: 640 });
      await shown(menu.getByText(say("settings.providers.pi.signIn")));
      await page.keyboard.press("Escape");
      await page.goto("applycalm://app/index.html#settings/pi");
      await page.getByRole("button", { name: say("settings.providers.unkeep") }).click();
      await shown(page.locator("[data-part=keep-provider]"), { state: "hidden" });
      assert.equal(
        await page.evaluate(async () => (await window.applycalm.getSettings()).settings.piInPicker),
        undefined,
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "removing both providers blocks stale picks even after a catalog read",
  LIMIT,
  async () => {
    const folder = installed("access-remove");
    const say = messagesOf("en");
    const app = await startApp(
      folder,
      { language: "en", appearance: "dark", piInPicker: true, directInPicker: true },
      cues,
    );
    const { page } = app;
    try {
      await send(page, say, "https://sample.example/jobs/7");
      await trigger(page).click();
      await shown(popup(page).getByRole("option").filter({ hasText: other }));
      await shown(popup(page).getByText(say("composer.checkingModels")), { state: "hidden" });
      await page.keyboard.press("Escape");
      const application = shownId(page);
      for (const id of ["pi", "opencode"]) {
        await page.goto("applycalm://app/index.html#settings/" + id);
        await page.getByRole("button", { name: say("settings.providers.unkeep") }).click();
        await shown(
          page
            .locator("[data-part=keep-provider]")
            .getByRole("button", { name: say("settings.providers.unkeep") }),
          { state: "hidden" },
        );
      }
      const result = await page.evaluate(async (id) => {
        await window.applycalm.getOpenCodeModels("direct");
        await window.applycalm.getPiModels();
        await window.applycalm.pickJobAgent({
          application: id,
          openCode: true,
          model: "mistral/example",
        });
        await window.applycalm.pickJobAgent({ application: id, pi: true, model: "openai/sample" });
        return {
          agent: (await window.applycalm.getJob(id)).agent,
          count: (await window.applycalm.getErrors())?.count,
        };
      }, application);
      assert.equal(result.agent.model, null);
      assert.equal(result.count, 2);
      const log = join(freshFolder("access-error"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown OpenCode direct model.*Unknown Pi model/s);
    } finally {
      await app.close();
    }
  },
);
