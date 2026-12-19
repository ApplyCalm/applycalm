import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import {
  plantOpenCode,
  waitForCue,
} from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { freshFolder, LIMIT, STEP_MS, providerRootOf, shown, startApp, watchFront } from "./app.ts";
import { send, shownId } from "./job-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/pi-focus");
mkdirSync(shots, { recursive: true });
const model = "openai/sample";
const cues = { OPENAI_API_KEY: "synthetic" } as const;
const settings = { language: "en", appearance: "light" } as const;
const say = messagesOf("en");

async function returned(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

void test("a pending refresh cannot silently discard configured Pi reasoning", LIMIT, async () => {
  const folder = freshFolder("pi-pending-default");
  const program = plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, { ...settings, piModel: model, piEffort: "high" }, cues);
  const { page } = app;
  try {
    await send(page, say, "https://sample.example/jobs/7");
    const application = shownId(page);
    assert.ok(
      await page.evaluate(
        (id) => window.applycalm.pickJobAgent({ application: id, account: null }),
        application,
      ),
    );
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const menu = page.locator("[data-part=agent-popup]");
    const option = menu
      .locator("[role=option]:not([aria-disabled=true])")
      .filter({ hasText: model });
    await shown(option);
    writeFileSync(program + ".ts.stall", "");
    await returned(page);
    await shown(menu.getByText(say("composer.checkingModels")));
    const pick = () =>
      page.evaluate((input) => window.applycalm.pickJobAgent(input), {
        application,
        pi: true as const,
        model,
      });
    assert.equal(await pick(), false);
    assert.equal(
      (await page.evaluate((id) => window.applycalm.getJob(id), application)).agent.model,
      null,
    );
    renameSync(program + ".ts.stall", program + ".released");
    await returned(page);
    await shown(option);
    assert.ok(await pick());
    assert.equal(
      (await page.evaluate((id) => window.applycalm.getJob(id), application)).agent.effort,
      "high",
    );
  } finally {
    await app.close();
  }
});

for (const language of ["en", "ar"] as const) {
  void test(
    "Pi keeps a favorite omitted by a successful refresh in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-omitted-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(
        folder,
        { ...settings, language, piInPicker: true },
        { ...cues, MISTRAL_API_KEY: "synthetic" },
      );
      const { page } = app;
      const words = messagesOf(language);
      const plain = "mistral/plain";
      try {
        await page.evaluate(
          (id) =>
            localStorage.setItem(
              "applycalm.model.favorites",
              JSON.stringify([{ source: "pi", model: id }]),
            ),
          plain,
        );
        await send(page, words, "https://sample.example/jobs/7");
        await page.locator("[data-part=agent-picker]").click();
        const menu = page.locator("[data-part=agent-popup]");
        const enabled = menu
          .locator("[role=option]:not([aria-disabled=true])")
          .filter({ hasText: plain });
        await shown(enabled);
        writeFileSync(program + ".ts.omit-plain", "");
        await returned(page);
        await shown(enabled, { state: "hidden" });
        await shown(menu.getByText(words("composer.checkingModels")), { state: "hidden" });
        const row = menu.getByRole("option").filter({ hasText: plain });
        await attachmentShot(page, join(shots, language + "-omitted.png"));
        assert.equal(await row.count(), 1);
        assert.ok(await row.isDisabled());
        assert.equal(await row.locator("kbd").count(), 0);
        await shown(
          menu.getByRole("button", { name: words("composer.unfavorite", { model: plain }) }),
        );
        renameSync(program + ".ts.omit-plain", program + ".restored");
        await returned(page);
        await shown(enabled);
        assert.equal(await row.count(), 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a burst of Pi refreshes shares the queued check", LIMIT, async () => {
  const folder = freshFolder("pi-burst");
  const bin = join(providerRootOf(folder), "bin");
  const program = plantPi(bin);
  plantOpenCode(bin);
  writeFileSync(join(bin, "hold-version"), "");
  const app = await startApp(folder, settings, cues);
  try {
    writeFileSync(program + ".ts.count", "");
    const full = app.page.evaluate(() => window.applycalm.getProviders());
    await waitForCue(bin, "checking-version", STEP_MS);
    const pending = await app.page.evaluateHandle(async () => {
      const scans = Promise.all(
        Array.from({ length: 6 }, () => window.applycalm.getProviders("pi")),
      );
      await window.applycalm.getSettings();
      return { scans };
    });
    writeFileSync(join(bin, "version-released"), "");
    await full;
    const scans = await pending.evaluate((group) => group.scans);
    for (const scan of scans) {
      assert.deepEqual(
        scan.providers.map(({ id }) => id),
        ["pi"],
      );
      assert.equal(scan.providers[0]?.state, "found");
    }
    assert.equal(readFileSync(program + ".ts.versions", "utf8"), "vv");
  } finally {
    await app.close();
  }
});

for (const action of ["return", "reload", "new-menu"]) {
  void test("Pi rejects stale job picks after " + action, LIMIT, async () => {
    const folder = freshFolder("pi-old-" + action);
    const program = plantPi(join(providerRootOf(folder), "bin"));
    const app = await startApp(folder, { ...settings, piInPicker: true }, cues);
    const { page } = app;
    try {
      await send(page, say, "https://sample.example/jobs/7");
      const trigger = page.locator("[data-part=agent-picker]");
      await trigger.click();
      const menu = page.locator("[data-part=agent-popup]");
      await shown(menu.getByRole("option").filter({ hasText: model }));
      await page.keyboard.press("Escape");
      await shown(menu, { state: "hidden" });
      const application = shownId(page);
      renameSync(program, program + ".away");
      if (action === "return") await returned(page);
      if (action === "reload") {
        await page.reload();
        await shown(trigger);
      }
      if (action === "new-menu") {
        await page.evaluate(() => {
          location.hash = "profile";
        });
        await shown(trigger, { state: "hidden" });
        await page.evaluate((id) => {
          location.hash = "workspace/" + id;
        }, application);
        await trigger.click();
        await shown(menu.getByText(say("settings.providers.pi.failed")));
      }
      const saved = await page.evaluate((pick) => window.applycalm.pickJobAgent(pick), {
        application,
        pi: true as const,
        model,
      });
      assert.equal(saved, false);
      const log = join(freshFolder("pi-rejected-" + action), "errors.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown Pi model/);
    } finally {
      await app.close();
    }
  });
}

void test("a replacement Pi starts without the removed installation's draft", LIMIT, async () => {
  const folder = freshFolder("pi-replaced");
  const program = plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, settings, cues);
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/pi");
    const detail = page.locator("[data-part=provider-detail]");
    const picker = detail.locator("[data-part=pi-model]");
    await picker.click();
    await page.getByRole("option").filter({ hasText: "Scripted" }).click();
    await shown(detail.locator("[data-part=pi-effort]"));
    renameSync(program, program + ".away");
    await returned(page);
    await shown(detail.getByText(say("settings.providers.state.missing")));
    renameSync(program + ".away", program);
    writeFileSync(program + ".ts.stall", "");
    await returned(page);
    await shown(detail.getByText(say("settings.providers.state.missing")), { state: "hidden" });
    await shown(detail.getByText(say("settings.providers.checking")).first());
    assert.equal(await picker.count(), 0);
    renameSync(program + ".ts.stall", program + ".resumed");
    await returned(page);
    await shown(picker);
    assert.equal(await detail.locator("[data-part=pi-effort]").count(), 0);
  } finally {
    await app.close();
  }
});

for (const part of ["pi-model", "pi-effort", "keep-provider"]) {
  void test("a Pi refresh keeps focus and blocks changes on " + part, LIMIT, async () => {
    const folder = freshFolder("pi-check-" + part);
    const program = plantPi(join(providerRootOf(folder), "bin"));
    const app = await startApp(folder, { ...settings, piModel: model }, cues);
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#settings/pi");
      const detail = page.locator("[data-part=provider-detail]");
      const button =
        part === "keep-provider"
          ? detail.getByRole("button", { name: say("settings.providers.keep") })
          : detail.locator("[data-part=" + part + "]");
      await shown(button);
      await button.focus();
      writeFileSync(program + ".ts.stall", "");
      await returned(page);
      await shown(detail.getByText(say("settings.providers.checking")).first());
      assert.equal(await button.count(), 1);
      assert.ok(await button.evaluate((item) => item.matches(":focus")));
      assert.ok(await button.isDisabled());
      await page.keyboard.press("Enter");
      await page.keyboard.press("s");
      assert.equal(await page.locator("[data-part=picker]").count(), 0);
      assert.ok(!readFileSync(join(folder, "settings.json"), "utf8").includes("piInPicker"));
    } finally {
      await app.close();
    }
  });
}

void test("hidden Providers waits for its return before running Pi", LIMIT, async () => {
  const folder = freshFolder("pi-hidden");
  const program = plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, settings, cues);
  const { page } = app;
  try {
    await page.goto("applycalm://app/index.html#settings/pi");
    await shown(page.locator("[data-part=pi-model]"));
    await page.evaluate(() => {
      location.hash = "settings/general";
    });
    await shown(page.locator("[data-part=pi-model]"), { state: "hidden" });
    writeFileSync(program + ".ts.count", "");
    writeFileSync(program + ".ts.versions", "");
    await returned(page);
    await page.evaluate(() => window.applycalm.getProviders());
    assert.equal(readFileSync(program + ".ts.versions", "utf8"), "v");
    renameSync(program, program + ".away");
    await page.evaluate(() => {
      location.hash = "settings/pi";
    });
    await shown(
      page
        .locator("[data-part=provider-detail]")
        .getByText(say("settings.providers.state.missing")),
    );
    assert.equal(await page.locator("[data-part=pi-model]").count(), 0);
  } finally {
    await app.close();
  }
});
