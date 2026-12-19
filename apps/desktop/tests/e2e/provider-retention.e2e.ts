import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const say = messagesOf("en");
const key = "applycalm.model.favorites";
const defaults = { language: "en", appearance: "light" } as const;
const link = "https://sample.example/jobs/7";

for (const visible of [true, false]) {
  const reason = visible ? "disconnected" : "hidden";
  void test("cleanup keeps favourites from " + reason + " providers", LIMIT, async () => {
    const folder = freshFolder("retention-" + reason);
    const bin = join(providerRootOf(folder), "bin");
    plantPi(bin);
    plantOpenCode(bin);
    const app = await startApp(folder, {
      ...defaults,
      piInPicker: visible,
      directInPicker: visible,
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
}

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
    const button = page.locator("[data-part=keep-provider] button");
    await button.click();
    await shown(button.filter({ hasText: say("settings.providers.unkeep") }));
    await button.dispatchEvent("click", { detail: 2 });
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

for (const provider of ["Pi", "OpenCode"]) {
  void test(provider + " reports a failed check without a search message", LIMIT, async () => {
    const folder = freshFolder("retention-failure-" + provider);
    const pi = provider === "Pi";
    const app = await startApp(folder, { ...defaults, piInPicker: pi, directInPicker: !pi });
    const { page } = app;
    try {
      await send(page, say, link);
      await page.locator("[data-part=agent-picker]").click();
      const menu = page.locator("[data-part=agent-popup]");
      await menu.getByRole("button", { name: provider, exact: true }).click();
      const message = pi
        ? say("settings.providers.pi.failed")
        : say("settings.providers.openCode.failed");
      await shown(menu.getByText(message));
      assert.equal(await menu.getByText(say("picker.none")).count(), 0);
    } finally {
      await app.close();
    }
  });
}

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
    await shown(page.locator("[data-part=opencode-use]"));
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
