import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { addToMenu, runsRow } from "./agent-menu.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const say = messagesOf("en");
const key = "applycalm.model.favorites";
const defaults = { language: "en", appearance: "light" } as const;
const link = "https://sample.example/jobs/7";
const shots = join(import.meta.dirname, "../../dist/e2e/provider-retention");
mkdirSync(shots, { recursive: true });

void test("a saved OpenCode favorite survives a failed first check in ar", LIMIT, async () => {
  const folder = freshFolder("restart-favorite-ar");
  const bin = join(providerRootOf(folder), "bin");
  const program = plantOpenCode(bin);
  writeFileSync(join(bin, "mistral"), "");
  const words = messagesOf("ar");
  const model = "mistral/example";
  const settings = { ...defaults, language: "ar", directInPicker: true } as const;
  const first = await startApp(folder, settings);
  try {
    await send(first.page, words, link);
    await first.page.locator("[data-part=agent-picker]").click();
    const star = first.page.getByRole("button", {
      name: words("composer.favorite", { model }),
    });
    await star.click();
    await shown(first.page.getByRole("button", { name: words("composer.unfavorite", { model }) }));
  } finally {
    await first.close();
  }
  const removed = join(bin, "removed");
  renameSync(program, removed);
  const app = await startApp(folder, settings);
  const { page } = app;
  try {
    await send(page, words, "https://sample.example/jobs/8");
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(menu.getByText(words("settings.providers.openCode.failed")));
    const favorites = { name: words("composer.favorites"), pressed: true, exact: true };
    await shown(menu.getByRole("button", favorites));
    assert.equal(await menu.getByText(words("composer.missingFavorites")).count(), 0);
    assert.equal(await menu.getByText(words("composer.removeMissing")).count(), 0);
    await attachmentShot(page, join(shots, "ar-restart.png"));
    const option = menu.getByRole("option").filter({ hasText: model });
    assert.equal(await option.count(), 1);
    assert.equal(await option.isDisabled(), true);
    assert.equal(await option.locator("kbd").count(), 0);
    await shown(menu.getByRole("button", { name: words("composer.unfavorite", { model }) }));
    renameSync(removed, program);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await shown(menu.locator("[role=option]:not([aria-disabled=true])").filter({ hasText: model }));
    assert.equal(await option.count(), 1);
    await option.click();
    await shown(trigger.filter({ hasText: model }));
    const agent = await page.evaluate(
      async (id) => (await window.applycalm.getJob(id)).agent,
      shownId(page),
    );
    assert.equal(agent.model, model);
    assert.equal(agent.openCode, true);
  } finally {
    await app.close();
  }
});

void test("search only warns about unavailable models in the results in ar", LIMIT, async () => {
  const folder = freshFolder("filtered-models-ar");
  const words = messagesOf("ar");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "mistral"), "");
  const app = await startApp(folder, {
    ...defaults,
    language: "ar",
    openCode: { source: "direct", model: "openai/sample" },
  });
  const { page } = app;
  try {
    await send(page, words, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    const warning = menu.getByText(words("settings.providers.openCode.unavailable"));
    await shown(warning);
    const search = menu.getByRole("combobox");
    await search.fill("mistral");
    await shown(menu.getByRole("option").filter({ hasText: "mistral/example" }));
    await attachmentShot(page, join(shots, "ar-search.png"));
    assert.equal(await warning.count(), 0);
    await search.fill("openai");
    await shown(warning);
    assert.equal(
      await menu.getByRole("option").filter({ hasText: "openai/sample" }).isDisabled(),
      true,
    );
  } finally {
    await app.close();
  }
});

void test("cleanup keeps favourites from disconnected providers", LIMIT, async () => {
  const folder = freshFolder("retention-disconnected");
  const bin = join(providerRootOf(folder), "bin");
  plantPi(bin);
  plantOpenCode(bin);
  const app = await startApp(folder, {
    ...defaults,
    piInPicker: true,
    directInPicker: true,
  });
  const { page } = app;
  try {
    const favorites = [
      { source: "pi", model: "openai/sample" },
      { source: "openCode", model: "mistral/example" },
    ];
    await page.evaluate(
      (input) => localStorage.setItem(input.key, JSON.stringify(input.favorites)),
      { key, favorites },
    );
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(menu.getByText(say("composer.missingFavorites")));
    await shown(menu.getByText(say("composer.checkingModels")), { state: "hidden" });
    assert.equal(
      await menu.getByRole("button", { name: say("composer.removeMissing") }).count(),
      0,
    );
    assert.equal(
      await page.evaluate((name) => localStorage.getItem(name), key),
      JSON.stringify(favorites),
    );
  } finally {
    await app.close();
  }
});

void test("cleanup drops only retired models from a connected account", LIMIT, async () => {
  const folder = freshFolder("retention-partial");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(
    folder,
    { ...defaults, piInPicker: true },
    { OPENAI_API_KEY: "synthetic" },
  );
  const { page } = app;
  try {
    const kept = [
      { source: "openCode", model: "mistral/example" },
      { source: "pi", model: "mistral/plain" },
      { source: "pi", model: "openai/sample" },
    ];
    const all = [...kept, { source: "pi", model: "openai/retired" }];
    await page.evaluate((input) => localStorage.setItem(input.key, JSON.stringify(input.all)), {
      key,
      all,
    });
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await shown(menu.getByRole("option").filter({ hasText: "openai/sample" }));
    const remove = menu.getByRole("button", { name: say("composer.removeMissing") });
    await remove.click();
    await shown(remove, { state: "hidden" });
    assert.equal(
      await page.evaluate((name) => localStorage.getItem(name), key),
      JSON.stringify(kept),
    );
  } finally {
    await app.close();
  }
});

void test("a disconnected OpenCode tab gives just the sign-in instructions", LIMIT, async () => {
  const folder = freshFolder("retention-direct");
  plantOpenCode(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, { ...defaults, directInPicker: true });
  const { page } = app;
  try {
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await menu.getByRole("button", { name: "OpenCode", exact: true }).click();
    await shown(menu.getByText(say("settings.providers.openCode.signIn")));
    assert.equal(await menu.getByText(say("picker.none")).count(), 0);
  } finally {
    await app.close();
  }
});

void test("a double click on Add to menu keeps Pi", LIMIT, async () => {
  const folder = freshFolder("retention-double");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, defaults, { OPENAI_API_KEY: "synthetic" });
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/pi");
    await addToMenu(page, say);
    const remove = page.locator("[data-part=keep-provider] button");
    await shown(remove.filter({ hasText: say("settings.providers.unkeep") }));
    // The second click of the two lands on the link that took the button's place.
    await runsRow(page).getByRole("link").dispatchEvent("click", { detail: 2 });
    await shown(runsRow(page));
    assert.match(page.url(), /#settings\/pi$/);
    await remove.dispatchEvent("click", { detail: 2 });
    await page.evaluate(() => window.applycalm.changeSettings({ appearance: "dark" }));
  } finally {
    await app.close();
  }
  assert.match(readFileSync(join(folder, "settings.json"), "utf8"), /"piInPicker": true/);
});

void test("OpenCode can leave the menu while its catalog is still loading", LIMIT, async () => {
  const folder = freshFolder("retention-loading");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  writeFileSync(join(bin, "stall"), "");
  const app = await startApp(folder, { ...defaults, directInPicker: true });
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/opencode");
    await page.locator("[data-part=opencode-source]").click();
    await page
      .getByRole("option")
      .filter({ hasText: say("settings.providers.openCode.direct") })
      .click();
    await shown(
      page
        .locator("[data-part=provider-detail]")
        .getByText(say("settings.providers.checking"))
        .first(),
    );
    const remove = page.getByRole("button", { name: say("settings.providers.unkeep") });
    assert.equal(await remove.count(), 1);
    await remove.click();
    await shown(remove, { state: "hidden" });
    assert.equal(
      await page.evaluate(
        async () => (await window.applycalm.getSettings()).settings.directInPicker,
      ),
      undefined,
    );
  } finally {
    await app.close();
  }
});

void test("removing OpenCode keeps its current job and saved favourite", LIMIT, async () => {
  const folder = freshFolder("retention-active");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  const app = await startApp(folder, { ...defaults, directInPicker: true });
  const { page } = app;
  try {
    await send(page, say, link);
    const picker = page.locator("[data-part=agent-picker]");
    await picker.click();
    const id = shownId(page);
    const menu = page.locator("[data-part=agent-popup]");
    const model = "openai/sample";
    await menu.getByRole("button", { name: say("composer.favorite", { model }) }).click();
    await menu.getByRole("option").filter({ hasText: model }).click();
    await shown(picker.filter({ hasText: model }));
    await page.keyboard.press("Escape");
    await page.goto("applycalm://app/index.html#settings/opencode");
    const remove = page.getByRole("button", { name: say("settings.providers.unkeep") });
    await remove.click();
    await shown(remove, { state: "hidden" });
    await page.goto("applycalm://app/index.html#workspace/" + id);
    await shown(picker.filter({ hasText: model }));
    await picker.click();
    await shown(menu.getByRole("button", { name: say("composer.unfavorite", { model }) }));
    const agent = await page.evaluate(
      async (application) => (await window.applycalm.getJob(application)).agent,
      id,
    );
    assert.equal(agent.openCode, true);
    assert.equal(agent.model, model);
  } finally {
    await app.close();
  }
});

void test("OpenCode reports a failed check without a search message", LIMIT, async () => {
  const folder = freshFolder("retention-failure");
  const app = await startApp(folder, { ...defaults, directInPicker: true });
  const { page } = app;
  try {
    await send(page, say, link);
    await page.locator("[data-part=agent-picker]").click();
    const menu = page.locator("[data-part=agent-popup]");
    await menu.getByRole("button", { name: "OpenCode", exact: true }).click();
    await shown(menu.getByText(say("settings.providers.openCode.failed")));
    assert.equal(await menu.getByText(say("picker.none")).count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "removing a missing provider by keyboard returns focus to its heading",
  LIMIT,
  async () => {
    const folder = freshFolder("retention-focus");
    const app = await startApp(folder, { ...defaults, piInPicker: true });
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#settings/pi");
      const detail = page.locator("[data-part=provider-detail]");
      await shown(detail.getByText(say("settings.providers.state.missing"), { exact: true }));
      const remove = detail.getByRole("button", { name: say("settings.providers.unkeep") });
      await remove.press("Enter");
      await shown(remove, { state: "hidden" });
      assert.ok(
        await detail
          .getByRole("heading", { name: "Pi", exact: true })
          .evaluate((node) => node.matches(":focus")),
      );
    } finally {
      await app.close();
    }
  },
);

void test("OpenCode keeps Remove under the pointer during a focus refresh", LIMIT, async () => {
  const folder = freshFolder("retention-refresh");
  const bin = join(providerRootOf(folder), "bin");
  plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  const app = await startApp(folder, { ...defaults, directInPicker: true });
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/opencode");
    await page.locator("[data-part=opencode-source]").click();
    await page
      .getByRole("option")
      .filter({ hasText: say("settings.providers.openCode.direct") })
      .click();
    await shown(page.locator("[data-part=runs]"));
    const remove = page.getByRole("button", { name: say("settings.providers.unkeep") });
    await remove.focus();
    const before = await remove.boundingBox();
    writeFileSync(join(bin, "stall"), "");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await shown(
      page
        .locator("[data-part=provider-detail]")
        .getByText(say("settings.providers.checking"))
        .first(),
    );
    assert.ok(await remove.evaluate((button) => button.matches(":focus")));
    assert.deepEqual(await remove.boundingBox(), before);
  } finally {
    await app.close();
  }
});
