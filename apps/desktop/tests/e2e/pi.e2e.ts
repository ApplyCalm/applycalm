import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/pi73-after");
mkdirSync(shots, { recursive: true });

void test("Pi direct models in ar", LIMIT, async () => {
  const folder = freshFolder("pi-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const cues = { OPENAI_API_KEY: "synthetic" } as const;
  const app = await startApp(folder, { language: "ar", appearance: "light" }, cues);
  const say = messagesOf("ar");
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await page.goto("applycalm://app/index.html#settings/pi");
    const detail = page.locator("[data-part=provider-detail]");
    await shown(detail.getByText(say("settings.providers.status.found")).first());
    await detail.evaluate((element) => element.scrollIntoView({ block: "start" }));
    const picker = detail.locator("[data-part=pi-model]");
    await shown(picker);
    assert.equal(await picker.count(), 1);
    await picker.click();
    const options = page.getByRole("option");
    await shown(options.filter({ hasText: "Scripted" }));
    assert.equal(await options.count(), 1);
    await options.first().click();
    await shown(detail.getByText("openai/sample", { exact: true }));
    await page.screenshot({ path: join(shots, "ar-settings.png") });
    const effort = detail.locator("[data-part=pi-effort]");
    await shown(effort);
    await effort.click();
    await options.getByText(say("settings.providers.effort.high"), { exact: true }).click();
    await shown(effort.filter({ hasText: say("settings.providers.effort.high") }));
    assert.ok(!readFileSync(join(folder, "settings.json"), "utf8").includes("piEffort"));
    const original = await picker.elementHandle();
    await detail.locator("[data-part=pi-use] button").click();
    await shown(detail.getByText(say("settings.providers.pi.active")));
    assert.equal(await detail.getByText(say("settings.providers.pi.available")).count(), 0);
    assert.ok(
      await original.evaluate((element) => element.isConnected),
      "Activating Pi replaced the loaded model picker",
    );
    const saved = readFileSync(join(folder, "settings.json"), "utf8");
    assert.match(saved, /openai\/sample/);
    assert.match(saved, /"piEffort"\s*:\s*"high"/);
    assert.ok(!saved.includes("synthetic"));
  } finally {
    await app.close();
  }
});

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`Pi needs a link and names the CV recipient in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`pi-use-${language}`);
    const piModel = "openai/sample";
    const app = await startApp(folder, { language, appearance, piModel });
    const say = messagesOf(language);
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await shown(page.getByText(say("settings.providers.pi.link")));
      await page.screenshot({ path: join(shots, `${language}-new.png`) });
      const box = page.getByRole("textbox", { name: say("composer.label") });
      await box.fill("Sample Shop support");
      assert.ok(await page.getByRole("button", { name: say("composer.send") }).isDisabled());
      await box.fill("");
      await page
        .locator("[data-part=sidebar]")
        .getByRole("link", { name: say("frame.cv") })
        .click();
      await page.getByRole("button", { name: say("cvs.add") }).click();
      await dropFile(page, "lina.pdf");
      await shown(page.getByText(say("import.piNote", { model: piModel })));
      await page.screenshot({ path: join(shots, `${language}-import.png`) });
      await page.getByRole("button", { name: say("import.find") }).click();
      await shown(page.getByText(say("import.nothing")));
      await page.goto("applycalm://app/index.html#workspace");
      await send(page, say, "https://sample.example/jobs/7");
      const picker = page.locator("[data-part=agent-picker]");
      await shown(picker.filter({ hasText: piModel }));
      await picker.click();
      const popup = page.locator("[data-part=agent-popup]");
      await shown(popup.getByText(say("settings.providers.pi.failed")));
      assert.equal(await popup.getByRole("option").filter({ hasText: piModel }).count(), 1);
      await popup.getByRole("option", { name: say("composer.ownCodex") }).click();
      await shown(picker.filter({ hasText: say("composer.ownCodex") }));
      await popup.getByRole("option").filter({ hasText: piModel }).click();
      await shown(picker.filter({ hasText: piModel }));
      await page.screenshot({ path: join(shots, `${language}-picker.png`) });
    } finally {
      await app.close();
    }
  });

void test("Pi setup in ar, installed true", LIMIT, async () => {
  const folder = freshFolder("pi-setup-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, { language: "ar", appearance: "dark" });
  const say = messagesOf("ar");
  const { page } = app;
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await page.goto("applycalm://app/index.html#settings/pi");
    const detail = page.locator("[data-part=provider-detail]");
    await shown(detail.getByText(say("settings.providers.pi.signIn")));
    await detail.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: join(shots, "ar-key.png") });
    assert.equal(await detail.locator("[data-part=pi-use]").count(), 0);
  } finally {
    await app.close();
  }
});

void test("Pi identifies an unavailable saved model in ar", LIMIT, async () => {
  const folder = freshFolder("pi-unavailable-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const piModel = "anthropic/prior";
  const settings = { language: "ar", appearance: "light", piModel } as const;
  const app = await startApp(folder, settings, { OPENAI_API_KEY: "synthetic" });
  const { page } = app;
  const say = messagesOf("ar");
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await page.goto("applycalm://app/index.html#settings/pi");
    const detail = page.locator("[data-part=provider-detail]");
    const picker = detail.locator("[data-part=pi-model]");
    await shown(picker);
    await detail.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: join(shots, "ar-unavailable.png") });
    const current = say("settings.providers.openCode.current", { model: piModel });
    assert.equal(await detail.getByText(current).count(), 0);
    await shown(detail.getByText(say("settings.providers.pi.unavailable", { model: piModel })));
    assert.ok(await detail.locator("[data-part=pi-use] button").isDisabled());
    await picker.click();
    await page.getByRole("option").filter({ hasText: "Scripted" }).click();
    await detail.locator("[data-part=pi-use] button").click();
    await shown(detail.getByText(say("settings.providers.pi.active")));
  } finally {
    await app.close();
  }
});

void test("Pi shows one way forward after two searches in ar", LIMIT, async () => {
  const folder = freshFolder("pi-search-ar");
  writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns: [{ calls: [], says: "NONE" }] }));
  const app = await startApp(folder, { language: "ar", appearance: "light" });
  const say = messagesOf("ar");
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await send(page, say, "Sample Shop support");
    const retry = page.getByRole("button", { name: say("run.tryAgain") });
    await shown(retry);
    await retry.click();
    await shown(retry.nth(1));
    await page.evaluate(() => window.applycalm.changeSettings({ piModel: "openai/sample" }));
    await page.reload();
    await shown(page.locator("[data-part=agent-picker]").filter({ hasText: "openai/sample" }));
    const notice = page.getByText(say("settings.providers.pi.link"));
    await shown(notice.first());
    await page.screenshot({ path: join(shots, "ar-search.png") });
    assert.equal(await notice.count(), 1);
    assert.equal(await retry.count(), 0);
    assert.equal(
      await page
        .locator("[data-part=feed]")
        .getByText(say("run.tryAgain"), { exact: false })
        .count(),
      0,
    );
  } finally {
    await app.close();
  }
});

void test("a stopped Pi turn in ar keeps its agent name", LIMIT, async () => {
  const folder = freshFolder("pi-stopped-ar");
  writeFileSync(
    fakeHarnessFile(folder),
    JSON.stringify({ turns: [{ calls: [], ended: "interrupted" }] }),
  );
  const app = await startApp(folder, {
    language: "ar",
    appearance: "light",
    piModel: "openai/sample",
  });
  const say = messagesOf("ar");
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await send(page, say, "https://sample.example/jobs/7");
    await shown(page.getByRole("button", { name: say("run.tryAgain") }));
    await page.screenshot({ path: join(shots, "ar-stopped.png") });
    const feed = page.locator("[data-part=feed]");
    assert.equal(await feed.getByText(say("run.ended.stopped")).count(), 0);
    await shown(feed.getByText(say("run.ended.piStopped")));
  } finally {
    await app.close();
  }
});

void test("the app stayed in the background", neverInFront);
