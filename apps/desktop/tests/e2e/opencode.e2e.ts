import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import type { Page } from "playwright-core";
import { test } from "node:test";
import { addToMenu, pickAgent, pickCodex, runsRow, toMessageBox } from "./agent-menu.ts";
import {
  freshFolder,
  openScreen,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { endings, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/oc-preview-after");
mkdirSync(shots, { recursive: true });

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(`OpenCode choices in ${language}, ${appearance}`, LIMIT, async () => {
    const folder = freshFolder(`opencode-${language}-${appearance}`);
    const bin = join(providerRootOf(folder), "bin");
    plantOpenCode(bin);
    const app = await startApp(folder, { language, appearance });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await openScreen(page, "settings/opencode");
      const detail = page.locator("[data-part=provider-detail]");
      // The whole text, as the page also says that an agent "isn't ready yet".
      await shown(detail.getByText(say("settings.providers.status.ready"), { exact: true }));
      for (const size of [
        { width: 1280, height: 800 },
        { width: 960, height: 640 },
      ]) {
        await setPageSize(page, size);
        await shown(detail.getByRole("heading", { name: "OpenCode" }));
        await detail.evaluate((element) => element.scrollIntoView({ block: "start" }));
        await page.screenshot({
          path: join(shots, `${language}-${appearance}-${size.width}.png`),
        });
      }
      assert.equal(await detail.locator("[data-part=opencode-source]").count(), 1);
      await page.goto("applycalm://app/index.html#settings/opencode");
      await setPageSize(page, { width: 1280, height: 800 });
      await chooseModel(page, say, bin, language + "-" + appearance);
      assert.match(readFileSync(join(folder, "settings.json"), "utf8"), /openai\/sample/);
      await page.goto("applycalm://app/index.html#workspace/new");
      await pickCodex(page, say);
      await page.goto("applycalm://app/index.html#settings/codex");
      // This computer has no Codex signed in, so its page says that nothing starts until it is.
      await shown(runsRow(page).getByText(say("settings.providers.runsNotReady")));
      await shown(
        runsRow(page).getByRole("button", { name: say("settings.providers.runsMissing") }),
      );
      assert.ok(!readFileSync(join(folder, "settings.json"), "utf8").includes('"openCode"'));
    } finally {
      await app.close();
    }
  });
}

void test(`OpenCode names the recipients before a search or import in ar`, LIMIT, async () => {
  const folder = freshFolder(`opencode-notices-ar`);
  const openCode = { source: "direct", model: "openai/sample" } as const;
  const app = await startApp(folder, { language: "ar", appearance: "light", openCode });
  const say = messagesOf("ar");
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    await shown(page.getByText(say("start.title")));
    await page.screenshot({ path: join(shots, "ar-new.png") });
    const search = await page.getByText(say("settings.providers.openCode.search")).count();
    await page
      .locator("[data-part=sidebar]")
      .getByRole("link", { name: say("frame.cv") })
      .click();
    await page.getByRole("button", { name: say("cvs.add") }).click();
    await dropFile(page, "lina.pdf");
    await shown(page.getByText(say("import.read"), { exact: true }));
    await page.screenshot({ path: join(shots, "ar-import.png") });
    assert.equal(search, 1);
    assert.equal(await page.getByText(say("import.readyNote")).count(), 0);
    await shown(page.getByText(say("import.openCodeNote", { model: openCode.model })));
    await page.getByRole("button", { name: say("import.find") }).click();
    await shown(page.getByText(say("import.nothing")));
    await page.goto("applycalm://app/index.html#workspace");
    await send(page, say, "Sample Shop support");
    await shown(page.getByText(say("run.ended.openCodeSearch")));
    assert.deepEqual(await endings(page), ["failed: openCodeSearch"]);
    const picker = await retrySearch(page, say, "ar", { model: openCode.model, folder });
    await page.goto("applycalm://app/index.html#settings/opencode");
    await shown(page.getByText(say("settings.providers.state.missing"), { exact: true }));
    await page.keyboard.press("Escape");
    // The application keeps OpenCode once the person picks Codex for a new one.
    const application = shownId(page);
    await page.goto("applycalm://app/index.html#workspace/new");
    await pickCodex(page, say);
    await page.goto(`applycalm://app/index.html#workspace/${application}`);
    await shown(picker.filter({ hasText: openCode.model }), { timeout: 3000 });
  } finally {
    await app.close();
  }
});

async function retrySearch(
  page: Page,
  say: Say,
  language: string,
  { model, folder }: { model: string; folder: string },
) {
  const picker = page.locator("[data-part=agent-picker]");
  assert.equal(await picker.count(), 1);
  await shown(picker.filter({ hasText: model }));
  const notice = page.getByText(say("run.searchRetry", { model }));
  await shown(notice);
  await page.screenshot({ path: join(shots, language + "-job.png") });
  await picker.click();
  const popup = page.locator("[data-part=agent-popup]");
  const own = popup.getByRole("option", { name: say("composer.ownCodex"), exact: true });
  await shown(own);
  await page.screenshot({ path: join(shots, language + "-picker.png") });
  await own.click();
  await shown(picker.filter({ hasText: say("composer.ownCodex") }));
  assert.equal(await notice.count(), 0);
  const saved = popup.getByRole("option").filter({ hasText: model });
  await shown(popup.getByText(say("settings.providers.openCode.failed")));
  // Codex is the usual agent now, so nothing keeps the model of a missing tool in the menu.
  assert.equal(await saved.count(), 0);
  const bin = join(providerRootOf(folder), "bin");
  const program = plantOpenCode(bin);
  writeFileSync(join(bin, "connected"), "");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await saved.click();
  await shown(picker.filter({ hasText: model }));
  await page.keyboard.press("Escape");
  await shown(notice);
  renameSync(program, join(bin, "removed"));
  await page.getByRole("button", { name: say("run.tryAgain") }).click();
  await shown(page.getByText(say("run.ended.openCodeSearch")).nth(1));
  return picker;
}

void test("the app stayed in the background", neverInFront);

async function chooseModel(page: Page, say: Say, bin: string, shot: string) {
  const source = page.locator("[data-part=opencode-source]");
  const model = page.locator("[data-part=opencode-model]");
  const option = (title: string) => page.getByRole("option").filter({ hasText: title });
  await shown(source.filter({ hasText: say("settings.providers.openCode.choose") }));
  // The way to the message box starts at the source, which says what a run costs.
  const lead = { name: say("settings.providers.runsMissing"), exact: true };
  await runsRow(page).getByRole("button", lead).click();
  await shown(source.and(page.locator(":focus")));
  await source.click();
  await option(say("settings.providers.openCode.free")).click();
  await shown(page.getByText(say("settings.providers.openCode.hold")));
  await shown(model);
  await model.click();
  await shown(option("Hy4 flash Free"));
  assert.equal(await page.getByRole("option").count(), 3);
  await shown(option("DeepSeek V4.1 Flash"));
  await shown(option("MiMo-V2.6-Flash Free"));
  await page.screenshot({ path: join(shots, shot + "-catalog.png") });
  await option("Hy4 flash Free").click();
  await shown(page.getByText("opencode/hy4-flash-free", { exact: true }));
  // Free models run nothing yet, so the row leads on to a key instead of round to them.
  await shown(runsRow(page).getByText(say("settings.providers.openCode.freeWaits")));
  const key = { name: say("settings.providers.openCode.useKey"), exact: true };
  await runsRow(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: join(shots, shot + "-free.png") });
  await runsRow(page).getByRole("button", key).click();
  await shown(source.filter({ hasText: say("settings.providers.openCode.direct") }));
  await shown(source.and(page.locator(":focus")));
  await shown(page.getByText(say("settings.providers.openCode.signIn")));
  await page.getByRole("button", { name: say("settings.providers.openCode.retry") }).click();
  await shown(page.getByText(say("settings.providers.openCode.signIn")));
  writeFileSync(join(bin, "connected"), "");
  // Simulate returning from the terminal without taking the owner's keyboard focus.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const listed = page.locator("[data-part=menu-models]").filter({ hasText: "OpenAI / Sample" });
  await shown(listed);
  assert.equal(await model.count(), 0);
  await shown(page.getByText(say("settings.providers.openCode.search")));
  const risk = shot.startsWith("ar") ? "قاعدة بيانات" : "local database";
  assert.ok((await page.locator("[data-part=provider-detail]").innerText()).includes(risk));
  const disclosure = page.getByText(risk, { exact: false });
  const width = await disclosure.evaluate((el) => el.getBoundingClientRect().width);
  assert.ok(width > 400, "The storage warning needs a full row");
  await runsRow(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shown(runsRow(page).getByText(say("settings.providers.runsAdd")));
  assert.equal(await runsRow(page).getByRole("link").count(), 0);
  await page.screenshot({ path: join(shots, shot + "-direct.png") });
  await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
  await shown(listed);
  await addToMenu(page, say);
  await toMessageBox(page, say, "OpenCode");
  await pickAgent(page, "openai/sample");
  await page.goto("applycalm://app/index.html#settings/opencode");
  await shown(runsRow(page).getByText(say("settings.providers.runsThis")));
}
