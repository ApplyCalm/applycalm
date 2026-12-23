import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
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

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const high = say("settings.providers.effort.high");
  const low = say("settings.providers.effort.low");
  void test(`Pi keeps the default effort after restarting in ${language}`, LIMIT, async () => {
    const folder = freshFolder("pi-default-" + language);
    plantPi(join(providerRootOf(folder), "bin"));
    const settings = { language, appearance: "light", piModel } as const;
    const app = await startApp(folder, settings, cues);
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#settings/pi");
      const detail = page.locator("[data-part=provider-detail]");
      await shown(detail.getByText(say("settings.providers.pi.active")));
      await detail.evaluate((element) => element.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: join(shots, language + "-settings.png") });
      const effort = detail.locator("[data-part=pi-effort]");
      assert.equal(await effort.count(), 1);
      await effort.click();
      const options = page.getByRole("option");
      assert.equal(
        await options.filter({ hasText: say("settings.providers.effort.minimal") }).count(),
        0,
      );
      await options.getByText(high, { exact: true }).click();
      await shown(effort.filter({ hasText: high }));
      await setPageSize(page, { width: 960, height: 640 });
      await shown(effort);
      await effort.scrollIntoViewIfNeeded();
      await attachmentShot(page, join(shots, language + "-small.png"));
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

  void test(
    `Pi lists configured models and keeps effort per job in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-picker-" + language);
      plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "dark", piModel }, cues);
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
        const providers = new Intl.ListFormat(language, { type: "disjunction" }).format([
          "openai",
          "mistral",
        ]);
        await shown(popup.getByText(say("settings.providers.pi.sharing", { providers })));
        await attachmentShot(page, join(shots, language + "-picker.png"));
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
        await attachmentShot(page, join(shots, language + "-chosen.png"));
        await page.reload();
        await shown(trigger.filter({ hasText: low }));
        await trigger.click();
        const plain = "mistral/plain";
        await popup
          .getByRole("button", { name: say("composer.favorite", { model: plain }) })
          .click();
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
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `Pi shows a retired effort and lets the person clear it in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-retired-" + language);
      plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(
        folder,
        { language, appearance: "dark", piModel, piEffort: "max" },
        cues,
      );
      const { page } = app;
      const say = messagesOf(language);
      try {
        await setPageSize(page, { width: 960, height: 640 });
        await page.goto("applycalm://app/index.html#settings/pi");
        const effort = page.locator("[data-part=pi-effort]");
        await shown(effort);
        await shown(page.getByText(say("settings.providers.effortRetired")));
        await effort.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, language + "-retired.png"));
        assert.ok((await effort.innerText()).includes(say("settings.providers.effort.max")));
        await effort.click();
        const options = page.getByRole("option");
        assert.equal(
          await options.filter({ hasText: say("settings.providers.effort.max") }).count(),
          0,
        );
        await options
          .getByText(say("settings.providers.effortToolDefault"), { exact: true })
          .click();
        await shown(effort.filter({ hasText: say("settings.providers.effortToolDefault") }));
        await attachmentShot(page, join(shots, language + "-reset.png"));
      } finally {
        await app.close();
      }
    },
  );
}

void test("an old job can reset a retired Pi level without changing Settings", LIMIT, async () => {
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

void test(
  "Pi names a catalog failure while leaving the configured choice visible",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("missing-pi"), {
      language: "en",
      appearance: "light",
      piModel,
    });
    const { page } = app;
    const say = messagesOf("en");
    try {
      await send(page, say, "https://sample.example/jobs/7");
      await page.locator("[data-part=agent-picker]").click();
      const popup = page.locator("[data-part=agent-popup]");
      await shown(popup.getByRole("option").filter({ hasText: piModel }));
      await shown(popup.getByText(say("settings.providers.pi.failed")));
      assert.equal(await popup.getByRole("option").filter({ hasText: piModel }).count(), 1);
    } finally {
      await app.close();
    }
  },
);
