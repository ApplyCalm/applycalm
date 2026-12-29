import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { agentPicker, pickAgent } from "./agent-menu.ts";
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

async function checkLatePick(page: Page, plain: string) {
  const accepted = await page.evaluate(
    (application) =>
      window.applycalm.pickJobAgent({
        application,
        pi: true,
        model: "openai/sample",
        effort: "high",
      }),
    shownId(page),
  );
  const agent = await page.evaluate(
    async (id) => (await window.applycalm.getJob(id)).agent,
    shownId(page),
  );
  assert.equal(accepted, false);
  assert.equal(agent.model, plain);
  assert.equal(agent.effort, null);
}

const shots = join(import.meta.dirname, "../../dist/e2e/pi-reasoning");
mkdirSync(shots, { recursive: true });
const piModel = "openai/sample";
const cues = { OPENAI_API_KEY: "synthetic", MISTRAL_API_KEY: "synthetic" } as const;

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`Pi keeps the default effort after restarting in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const high = say("settings.providers.effort.high");
    const folder = freshFolder(`pi-default-${language}`);
    plantPi(join(providerRootOf(folder), "bin"));
    const settings = { language, appearance, piModel } as const;
    const app = await startApp(folder, settings, cues);
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#workspace/new");
      await agentPicker(page).click();
      const popup = page.locator("[data-part=agent-popup]");
      await shown(popup.getByRole("radio", { name: high, exact: true }));
      const minimal = { name: say("settings.providers.effort.minimal"), exact: true };
      assert.equal(await popup.getByRole("radio", minimal).count(), 0);
      await attachmentShot(page, join(shots, `${language}-new.png`));
      await page.keyboard.press("Escape");
      // The menu still shows while it closes, and a press on it then finds nothing.
      await shown(popup, { state: "hidden" });
      await pickAgent(page, piModel, { level: high });
      await setPageSize(page, { width: 960, height: 640 });
      await shown(agentPicker(page).filter({ hasText: high }));
      await attachmentShot(page, join(shots, `${language}-small.png`));
    } finally {
      await app.close();
    }
    const again = await startApp(folder, undefined, cues);
    try {
      await send(again.page, say, "https://sample.example/jobs/7");
      await shown(again.page.locator("[data-part=agent-picker]").filter({ hasText: high }));
    } finally {
      await again.close();
    }
  });

void test("Pi lists configured models and keeps effort per job in ar", LIMIT, async () => {
  const say = messagesOf("ar");
  const low = say("settings.providers.effort.low");
  const folder = freshFolder("pi-picker-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, { language: "ar", appearance: "dark", piModel }, cues);
  const { page } = app;
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await shown(trigger.filter({ hasText: piModel }));
    await trigger.click();
    const popup = page.locator("[data-part=agent-popup]");
    await shown(popup.getByRole("option").filter({ hasText: piModel }));
    await shown(popup.getByRole("radio", { name: low, exact: true }));
    const providers = new Intl.ListFormat("ar", { type: "disjunction" }).format([
      "openai",
      "mistral",
    ]);
    await shown(popup.getByText(say("settings.providers.pi.sharing", { providers })));
    await attachmentShot(page, join(shots, "ar-picker.png"));
    const search = popup.getByRole("combobox");
    await search.fill("Scripted");
    assert.equal(await popup.getByRole("option").filter({ hasText: piModel }).count(), 1);
    await search.fill("");
    const levels = popup.getByRole("radio");
    assert.equal(await levels.count(), 6);
    await levels.getByText(low, { exact: true }).click();
    await shown(trigger.filter({ hasText: low }));
    await setPageSize(page, { width: 1280, height: 800 });
    await shown(popup.getByRole("radio", { name: low, checked: true, exact: true }));
    await attachmentShot(page, join(shots, "ar-chosen.png"));
    await page.reload();
    await shown(trigger.filter({ hasText: low }));
    await trigger.click();
    const plain = "mistral/plain";
    await popup.getByRole("button", { name: say("composer.favorite", { model: plain }) }).click();
    await popup.getByRole("option").filter({ hasText: plain }).click();
    await shown(trigger.filter({ hasText: plain }));
    await shown(popup.getByText(say("composer.noEffort")));
    await page.keyboard.press("Escape");
    await trigger.click();
    await shown(popup.getByRole("option").filter({ hasText: plain }));
    assert.equal(await popup.getByRole("option").count(), 1);
  } finally {
    await app.close();
  }
});

void test("Pi shows a retired effort and lets the person clear it in ar", LIMIT, async () => {
  const folder = freshFolder("pi-retired-ar");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(
    folder,
    { language: "ar", appearance: "dark", piModel, piEffort: "max" },
    cues,
  );
  const { page } = app;
  const say = messagesOf("ar");
  try {
    await setPageSize(page, { width: 960, height: 640 });
    await page.goto("applycalm://app/index.html#workspace/new");
    const max = say("settings.providers.effort.max");
    await shown(agentPicker(page).filter({ hasText: max }));
    await agentPicker(page).click();
    const popup = page.locator("[data-part=agent-popup]");
    await shown(popup.getByText(say("settings.providers.effortRetired")));
    await attachmentShot(page, join(shots, "ar-retired.png"));
    assert.equal(await popup.getByRole("radio", { name: max, exact: true }).count(), 0);
    const own = { name: say("settings.providers.effortToolDefault"), exact: true };
    await popup.getByRole("radio", own).click();
    await shown(popup.getByRole("radio", { ...own, checked: true }));
    await attachmentShot(page, join(shots, "ar-reset.png"));
    const { piEffort } = await page.evaluate(
      async () => (await window.applycalm.getSettings()).settings,
    );
    assert.equal(piEffort, undefined);
  } finally {
    await app.close();
  }
});

void test("an old job can reset a retired Pi level, which stays reset", LIMIT, async () => {
  const folder = freshFolder("pi-retired-job");
  plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(
    folder,
    { language: "en", appearance: "light", piModel, piEffort: "max" },
    cues,
  );
  const say = messagesOf("en");
  const { page } = app;
  try {
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await shown(trigger.filter({ hasText: say("settings.providers.effort.max") }));
    await trigger.click();
    const popup = page.locator("[data-part=agent-popup]");
    const reset = popup.getByRole("radio", {
      name: say("settings.providers.effortToolDefault"),
    });
    await shown(reset);
    assert.equal(await popup.getByText(say("settings.providers.effortRetired")).count(), 1);
    await reset.click();
    await shown(
      popup.getByRole("radio", {
        name: say("settings.providers.effortToolDefault"),
        checked: true,
      }),
    );
    await page.reload();
    await shown(trigger.filter({ hasText: piModel }));
    const agent = await page.evaluate(
      async (id) => (await window.applycalm.getJob(id)).agent,
      shownId(page),
    );
    assert.equal(agent.effort, null);
    await trigger.click();
    await popup.getByRole("option").filter({ hasText: "mistral/plain" }).click();
    await shown(trigger.filter({ hasText: "mistral/plain" }));
    await popup.getByRole("option").filter({ hasText: piModel }).click();
    await shown(trigger.filter({ hasText: piModel }));
    assert.equal(await reset.isChecked(), true);
    assert.equal(await popup.getByText(say("settings.providers.effortRetired")).count(), 0);
  } finally {
    await app.close();
  }
});

void test("reopening with a warm Pi catalog keeps favourites available", LIMIT, async () => {
  const folder = freshFolder("pi-cache");
  const program = plantPi(join(providerRootOf(folder), "bin"));
  const app = await startApp(folder, { language: "en", appearance: "light", piModel }, cues);
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, "https://sample.example/jobs/7");
    const trigger = page.locator("[data-part=agent-picker]");
    await trigger.click();
    const popup = page.locator("[data-part=agent-popup]");
    const plain = "mistral/plain";
    await popup.getByRole("button", { name: say("composer.favorite", { model: plain }) }).click();
    await page.keyboard.press("Escape");
    await shown(popup, { state: "hidden" });
    renameSync(program, program + ".moved");
    await assert.rejects(
      page.evaluate(() => window.applycalm.getPiModels()),
      /Pi is missing/,
    );
    await trigger.click();
    await shown(
      popup.getByRole("button", { name: say("composer.favorites"), exact: true, pressed: true }),
    );
    const saved = popup.getByRole("option").filter({ hasText: plain });
    assert.equal(await saved.count(), 1);
    await saved.click();
    await shown(trigger.filter({ hasText: plain }));
    await checkLatePick(page, plain);
  } finally {
    await app.close();
  }
});

void test(
  "the app rejects an unknown Pi model and a level the model does not offer",
  LIMIT,
  async () => {
    const folder = freshFolder("pi-invalid");
    plantPi(join(providerRootOf(folder), "bin"));
    const app = await startApp(folder, { language: "en", appearance: "light", piModel }, cues);
    const { page } = app;
    try {
      await send(page, messagesOf("en"), "https://sample.example/jobs/7");
      const agent = await page.evaluate(async (application) => {
        await window.applycalm.getPiModels();
        await window.applycalm.pickJobAgent({ application, pi: true, model: "openai/unknown" });
        await window.applycalm.pickJobAgent({
          application,
          pi: true,
          model: "openai/sample",
          effort: "max",
        });
        return (await window.applycalm.getJob(application)).agent;
      }, shownId(page));
      assert.equal(agent.model, piModel);
      assert.equal(agent.effort, null);
      assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 2);
      const log = join(freshFolder("pi-invalid-log"), "expected.log");
      renameSync(join(folder, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), /Unknown Pi model.*Unknown Pi effort/s);
    } finally {
      await app.close();
    }
  },
);
