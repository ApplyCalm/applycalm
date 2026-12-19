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
import {
  freshFolder,
  LIMIT,
  STEP_MS,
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
const shots = join(import.meta.dirname, "../../dist/e2e/pi-focus");
mkdirSync(shots, { recursive: true });
const model = "openai/sample";
const cues = { OPENAI_API_KEY: "synthetic" } as const;

void test("a burst of Pi refreshes shares the queued check", LIMIT, async () => {
  const folder = freshFolder("pi-burst");
  const bin = join(providerRootOf(folder), "bin");
  const program = plantPi(bin);
  const app = await startApp(folder, { language: "en", appearance: "light" }, cues);
  try {
    writeFileSync(program + ".ts.count", "");
    const scans = await app.page.evaluate(() =>
      Promise.all(Array.from({ length: 6 }, () => window.applycalm.getProviders("pi"))),
    );
    for (const scan of scans) {
      assert.deepEqual(
        scan.providers.map(({ id }) => id),
        ["pi"],
      );
      assert.equal(scan.providers[0]?.state, "found");
    }
    assert.match(readFileSync(program + ".ts.versions", "utf8"), /^v{1,2}$/);
  } finally {
    await app.close();
  }
});

async function returned(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

async function openFavorite(page: Page, language: "en" | "ar") {
  await page.evaluate((id) => {
    localStorage.setItem(
      "applycalm.model.favorites",
      JSON.stringify([{ source: "pi", model: id }]),
    );
  }, model);
  await send(page, messagesOf(language), "https://sample.example/jobs/7");
  await page.locator("[data-part=agent-picker]").click();
  const menu = page.locator("[data-part=agent-popup]");
  const enabled = menu
    .locator("[role=option]:not([aria-disabled=true])")
    .filter({ hasText: model });
  await shown(enabled);
  return { menu, enabled };
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  void test(
    "a return during the initial provider scan supersedes its Pi result in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-overlap-" + language);
      const bin = join(providerRootOf(folder), "bin");
      plantOpenCode(bin);
      writeFileSync(join(bin, "hold-version"), "");
      const app = await startApp(folder, { language, appearance: "light" }, cues);
      try {
        const { page } = app;
        await page.goto("applycalm://app/index.html#settings/pi");
        await waitForCue(bin, "checking-version", STEP_MS);
        plantPi(bin);
        await returned(page);
        writeFileSync(join(bin, "version-released"), "");
        const detail = page.locator("[data-part=provider-detail]");
        const missing = detail.getByText(say("settings.providers.state.missing"));
        const picker = detail.locator("[data-part=pi-model]");
        await shown(picker.or(missing));
        assert.equal(await picker.count(), 1);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "a return on another provider updates Pi before opening its page in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-other-" + language);
      const app = await startApp(folder, { language, appearance: "light" }, cues);
      try {
        const { page } = app;
        await page.goto("applycalm://app/index.html#settings/claude");
        const row = page.locator("a[href$='settings/pi']");

        await shown(row.getByText(say("settings.providers.status.missing")));
        plantPi(join(providerRootOf(folder), "bin"));
        await returned(page);
        await row.click();
        const detail = page.locator("[data-part=provider-detail]");
        await shown(detail.getByRole("heading", { name: "Pi", exact: true }));
        const picker = detail.locator("[data-part=pi-model]");
        await shown(picker.or(detail.getByText(say("settings.providers.state.missing"))));
        assert.equal(await picker.count(), 1);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "Pi keeps a focused reasoning level during a job refresh in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-level-focus-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "light", piModel: model }, cues);

      try {
        const { page } = app;
        await send(page, say, "https://sample.example/jobs/7");
        const trigger = page.locator("[data-part=agent-picker]");
        await trigger.click();
        const menu = page.locator("[data-part=agent-popup]");
        const high = menu.getByRole("radio", {
          name: say("settings.providers.effort.high"),
          exact: true,
        });
        await shown(high);
        await high.focus();
        writeFileSync(program + ".ts.stall", "");
        await returned(page);
        await shown(menu.getByText(say("composer.checkingModels")));
        assert.equal(await high.count(), 1);
        assert.ok(await high.evaluate((item) => item.matches(":focus")));
        assert.ok(await high.isDisabled());
        assert.ok(await menu.getByRole("option").filter({ hasText: model }).isDisabled());
        await page.keyboard.press("Enter");
        assert.equal(
          (await page.evaluate((id) => window.applycalm.getJob(id), shownId(page))).agent.effort,
          null,
        );
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "a missing Pi draft does not blame the saved default in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-missing-draft-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(
        folder,
        { language, appearance: "light", piModel: model },
        { ...cues, MISTRAL_API_KEY: "synthetic" },
      );

      try {
        const { page } = app;
        await page.goto("applycalm://app/index.html#settings/pi");
        const detail = page.locator("[data-part=provider-detail]");
        const picker = detail.locator("[data-part=pi-model]");
        await shown(picker);
        await picker.click();
        await page.getByRole("option").filter({ hasText: "Plain" }).click();
        await shown(detail.getByText("mistral/plain", { exact: true }));
        writeFileSync(program + ".ts.omit-plain", "");
        await returned(page);
        const missing = (id: string) =>
          detail.getByText(say("settings.providers.pi.unavailable", { model: id }));
        await shown(missing(model).or(missing("mistral/plain")));
        assert.equal(await missing("mistral/plain").count(), 1);
        assert.equal(await missing(model).count(), 0);
        assert.ok(await detail.locator("[data-part=pi-use] button").isDisabled());
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "Pi keeps Remove in place and focused during a refresh in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-keep-focus-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "dark", piInPicker: true }, cues);
      try {
        const { page } = app;
        await page.goto("applycalm://app/index.html#settings/pi");
        const detail = page.locator("[data-part=provider-detail]");
        await shown(detail.locator("[data-part=pi-use]"));

        const remove = detail.getByRole("button", { name: say("settings.providers.unkeep") });
        await remove.focus();
        const before = await remove.boundingBox();
        writeFileSync(program + ".ts.stall", "");
        await returned(page);
        await shown(detail.getByText(say("settings.providers.checking")).first());
        assert.ok(await remove.evaluate((button) => button.matches(":focus")));
        assert.deepEqual(await remove.boundingBox(), before);
        assert.ok(await detail.locator("[data-part=pi-model]").isDisabled());
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "returning to a job after Pi is removed and restored in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-return-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "light", piInPicker: true }, cues);
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        const { menu, enabled } = await openFavorite(page, language);
        await page.keyboard.press("Escape");
        await shown(menu, { state: "hidden" });
        renameSync(program, program + ".away");
        await returned(page);
        await page.locator("[data-part=agent-picker]").click();
        const failed = menu.getByText(say("settings.providers.pi.failed"));
        await shown(enabled.or(failed));
        await attachmentShot(page, join(shots, language + "-removed.png"));
        assert.equal(await enabled.count(), 0);
        const saved = menu.getByRole("option").filter({ hasText: model });
        assert.ok(await saved.isDisabled());
        assert.equal(await saved.locator("kbd").count(), 0);
        const id = shownId(page);
        const accepted = await page.evaluate((pick) => window.applycalm.pickJobAgent(pick), {
          application: id,
          pi: true as const,
          model,
        });
        assert.equal(accepted, false);
        const log = join(freshFolder("retired-pi"), "errors.log");
        renameSync(join(folder, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), /Unknown Pi model/);
        renameSync(program + ".away", program);
        writeFileSync(program + ".ts.count", "");
        writeFileSync(program + ".ts.versions", "");
        await returned(page);
        await shown(enabled);
        assert.equal(readFileSync(program + ".ts.versions", "utf8"), "");
        assert.equal(await failed.count(), 0);
        assert.equal(
          (await page.evaluate((job) => window.applycalm.getJob(job), id)).agent.model,
          null,
        );
        await enabled.click();
        await shown(page.locator("[data-part=agent-picker]").filter({ hasText: model }));
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "Pi Settings detects installation and removal on return in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-install-" + language);
      const app = await startApp(folder, { language, appearance: "dark" }, cues);
      const { page } = app;
      try {
        await setPageSize(page, { width: 960, height: 640 });
        await page.goto("applycalm://app/index.html#settings/pi");
        const detail = page.locator("[data-part=provider-detail]");
        const missing = detail.getByText(say("settings.providers.state.missing"));
        await shown(missing);
        await attachmentShot(page, join(shots, language + "-missing.png"));
        const program = plantPi(join(providerRootOf(folder), "bin"));
        await returned(page);
        const picker = detail.locator("[data-part=pi-model]");
        await shown(picker);
        await picker.click();
        await page.getByRole("option").filter({ hasText: "Scripted" }).click();
        await shown(detail.getByText(model, { exact: true }));
        await detail.locator("[data-part=pi-use]").scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, language + "-installed.png"));
        renameSync(program, program + ".away");
        await returned(page);
        await shown(missing);
        assert.equal(await picker.count(), 0);
        assert.equal(await detail.locator("[data-part=pi-use]").count(), 0);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "a Pi settings draft survives a failed check and recovery in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-draft-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "light" }, cues);
      const { page } = app;

      try {
        await page.goto("applycalm://app/index.html#settings/pi");
        const detail = page.locator("[data-part=provider-detail]");
        const picker = detail.locator("[data-part=pi-model]");
        await shown(picker);
        await picker.click();
        await page.getByRole("option").filter({ hasText: "Scripted" }).click();
        const effort = detail.locator("[data-part=pi-effort]");
        await effort.click();
        const high = say("settings.providers.effort.high");
        await page.getByRole("option").getByText(high, { exact: true }).click();
        await shown(effort.filter({ hasText: high }));
        const use = detail.locator("[data-part=pi-use] button");
        await use.focus();
        writeFileSync(program + ".ts.stall", "");
        await returned(page);
        await shown(detail.getByText(say("settings.providers.checking")).first());
        assert.ok(await use.isDisabled());
        assert.ok(await use.evaluate((button) => button.matches(":focus")));
        await page.keyboard.press("Enter");
        assert.ok(!readFileSync(join(folder, "settings.json"), "utf8").includes("piModel"));
        await attachmentShot(page, join(shots, language + "-checking.png"));
        renameSync(program + ".ts.stall", program + ".resumed");
        writeFileSync(program + ".ts.invalid", "");
        await returned(page);
        await shown(detail.getByText(say("settings.providers.pi.failed")));
        renameSync(program + ".ts.invalid", program + ".repaired");
        await returned(page);
        await shown(picker);
        assert.equal(await effort.filter({ hasText: high }).count(), 1);
        assert.ok(!readFileSync(join(folder, "settings.json"), "utf8").includes("piEffort"));
        writeFileSync(program + ".ts.retired", "");
        await returned(page);
        await shown(detail.getByText(say("settings.providers.pi.retired")));
        assert.ok(await detail.locator("[data-part=pi-use] button").isDisabled());
        renameSync(program + ".ts.retired", program + ".restored");
        await returned(page);
        await shown(detail.locator("[data-part=pi-use] button:enabled"));
        await detail.locator("[data-part=pi-use] button").click();
        await shown(detail.getByText(say("settings.providers.pi.active")));
        assert.match(
          readFileSync(join(folder, "settings.json"), "utf8"),
          /"piEffort"\s*:\s*"high"/,
        );
      } finally {
        await app.close();
      }
    },
  );

  void test(
    "a return with the menu open retires a working Pi list in " + language,
    LIMIT,
    async () => {
      const folder = freshFolder("pi-open-" + language);
      const program = plantPi(join(providerRootOf(folder), "bin"));
      const app = await startApp(folder, { language, appearance: "dark", piInPicker: true }, cues);
      try {
        const { menu, enabled } = await openFavorite(app.page, language);
        const search = menu.getByRole("combobox");
        await search.fill("sample");
        renameSync(program, program + ".away");
        await returned(app.page);
        await shown(menu.getByText(say("settings.providers.pi.failed")));
        assert.equal(await search.inputValue(), "sample");
        assert.equal(await enabled.count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}
