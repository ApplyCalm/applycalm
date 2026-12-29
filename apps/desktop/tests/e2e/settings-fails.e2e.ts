// What Settings and the set-up say and keep as a save, a copy or a file window fails, or as the
// person is faster than a save, in the real app. Every program is a stand-in, and the app's own main
// process holds or fails an answer as the test says (limit-main.ts).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-fails
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { THREAD_CHANNELS } from "../../src/shared/threads.ts";
import { TOOL_CHANNELS } from "../../src/shared/tool-calls.ts";
import { LIMIT, openSettings, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { says } from "./close-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { type Computer, computer } from "./held-tools.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { messagesOf } from "./messages.ts";
import {
  addVariable,
  field,
  KEY,
  leaveRow,
  nameOf,
  pageOf,
  press,
  readSettings,
  saved,
  say,
  variable,
} from "./own-setup-steps.ts";
import { hasTool, newPerson, onStep, openCard, toAiStep } from "./setup-steps.ts";
import { parts } from "./trace-steps.ts";
import { FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const LIMITS = join(import.meta.dirname, "limit-main.ts");
const FAVORITES = "applycalm.model.favorites";
const MODEL = "sample-codex-model";
const shots = join(import.meta.dirname, "../../dist/e2e/settings-fails");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const fails = (page: Page, channel: string) => says(page, FAILS + channel);
/** The main process has done what the page said before, as it hears its words in their order. */
const heard = (page: Page, { folder }: Computer) =>
  holdsAnswer(page, folder, THREAD_CHANNELS.copyText);
/** The main process has begun each call the page made before, as calls arrive in their order. */
const arrived = (page: Page) => page.evaluate(() => window.applycalm.getSettings());
const alert = (page: Page, key: string) =>
  page.getByRole("alert").getByText(say(key), { exact: true });

const open = ({ folder, home }: Computer) =>
  startApp(
    folder,
    {
      language: "en",
      appearance: "light",
      codexPath: fileURLToPath(new URL("../key-codex.ts", import.meta.url)),
      codexModel: MODEL,
      traceAddress: "http://127.0.0.1:1/",
    },
    { CODEX_HOME: home, OPENAI_API_KEY: "synthetic", main: LIMITS },
  );

const custom = (page: Page) => page.locator("[data-part=custom-models]");
const modelField = (page: Page) =>
  custom(page).getByRole("textbox", { name: say("settings.customModels.field") });

/** Two models removed faster than they are saved leave no star, and what is typed meanwhile stays. */
async function customModels(page: Page, made: Computer) {
  await page.evaluate(
    ({ key, entries }) => {
      localStorage.setItem(key, JSON.stringify(entries));
    },
    {
      key: FAVORITES,
      entries: ["first", "second", "opus"].map((name) => ({
        source: "claude",
        model: `claude/${name}`,
      })),
    },
  );
  await openSettings(page, "providers");
  await pageOf(page, "claude");
  for (const name of ["first", "second"]) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one model after another
    await modelField(page).fill(name);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one model after another
    await modelField(page).press("Enter");
    // oxlint-disable-next-line eslint/no-await-in-loop -- one model after another
    await saved(made, `claude/${name}`);
  }
  await holdsAnswer(page, made.folder, TOOL_CHANNELS.change);
  for (const name of ["first", "second"])
    // oxlint-disable-next-line eslint/no-await-in-loop -- one press after another
    await press(page, say("settings.customModels.remove", { model: name })).click();
  await givesAnswer(page, TOOL_CHANNELS.change);
  // The list goes with its last model.
  await shown(custom(page).getByRole("list"), { state: "detached", timeout: STEP_MS });
  const stars = await page.evaluate((key) => localStorage.getItem(key), FAVORITES);
  assert.deepEqual(JSON.parse(stars ?? ""), [{ source: "claude", model: "claude/opus" }]);

  await holdsAnswer(page, made.folder, TOOL_CHANNELS.change);
  await modelField(page).fill("third");
  await modelField(page).press("Enter");
  await page.keyboard.type("-next");
  await givesAnswer(page, TOOL_CHANNELS.change);
  await shown(custom(page).getByRole("listitem").filter({ hasText: "third" }));
  assert.equal(await modelField(page).inputValue(), "third-next");
}

/** A window that can't open says so at its field, and a variable still saved stays on show. */
async function toolFields(page: Page, made: Computer) {
  await addVariable(page, 1, "SAMPLE_KEY", KEY);
  await saved(made, "SAMPLE_KEY");
  await leaveRow(page);
  await fails(page, CHANNELS.chooseCodexBinary);
  await press(page, say("settings.providers.own.browseBinary")).click();
  const unopened = alert(page, "settings.providers.browseFailed");
  await shown(unopened, { timeout: STEP_MS });
  await attachmentShot(page, join(shots, "en-window.png"));
  await field(page, say("settings.providers.pathLabel")).fill("/");
  await shown(unopened, { state: "detached" });
  await field(page, say("settings.providers.pathLabel")).fill("");

  await fails(page, TOOL_CHANNELS.change);
  await heard(page, made);
  const remove = say("settings.providers.own.removeVariable", { name: "SAMPLE_KEY" });
  await press(page, remove).click();
  const asks = page.getByRole("alertdialog");
  await asks.getByRole("button", { name: say("remove.confirm"), exact: true }).click();
  await shown(variable(page, 1).and(page.locator("[data-part=variable]")), { timeout: STEP_MS });
  await shown(alert(page, "settings.saveFailed").first(), { timeout: STEP_MS });
  assert.equal(await nameOf(page, 1).inputValue(), "SAMPLE_KEY");
  await attachmentShot(page, join(shots, "en-variable.png"));
}

/** Two variables whose removal is not kept are back in their places, the locked one with no value. */
async function removedInVain(page: Page, made: Computer) {
  await holdsAnswer(page, made.folder, TOOL_CHANNELS.change);
  await givesAnswer(page, TOOL_CHANNELS.change);
  await addVariable(page, 2, "OTHER_KEY", KEY);
  await saved(made, "OTHER_KEY");
  // Neither removal is answered before both are asked for.
  await holdsAnswer(page, made.folder, TOOL_CHANNELS.change, { kind: "noEncryption" });
  for (const name of ["SAMPLE_KEY", "OTHER_KEY"]) {
    const remove = say("settings.providers.own.removeVariable", { name });
    // oxlint-disable-next-line eslint/no-await-in-loop -- one press after another
    await press(page, remove).click();
    const asks = page.getByRole("alertdialog");
    // oxlint-disable-next-line eslint/no-await-in-loop -- one press after another
    await asks.getByRole("button", { name: say("remove.confirm"), exact: true }).click();
    // oxlint-disable-next-line eslint/no-await-in-loop -- one press after another
    await shown(asks, { state: "detached" });
  }
  assert.equal(await page.locator("[data-part=variable]").count(), 0);
  await givesAnswer(page, TOOL_CHANNELS.change);
  await shown(variable(page, 2).and(page.locator("[data-part=variable]")), { timeout: STEP_MS });
  assert.equal(await nameOf(page, 1).inputValue(), "SAMPLE_KEY");
  assert.equal(await nameOf(page, 2).inputValue(), "OTHER_KEY");
  const values = page.locator("[data-part=variable] input[type=password]");
  assert.deepEqual(
    await values.evaluateAll((all) => all.map((one) => one.matches(":placeholder-shown"))),
    [true, true],
  );
}

/** A Codex whose own settings stay as they are keeps its model too, and says that nothing is saved. */
async function codexReset(page: Page, made: Computer) {
  // A save that is kept takes the word of the failure before it away.
  const failed = alert(page, "settings.saveFailed");
  await openSettings(page, "general");
  await page.getByRole("radio", { name: say("settings.appearance.dark"), exact: true }).click();
  await shown(failed, { state: "detached", timeout: STEP_MS });
  await fails(page, TOOL_CHANNELS.change);
  await heard(page, made);
  await pageOf(page, "codex");
  await press(page, say("settings.providers.resetCodex")).click();
  const asks = page.getByRole("alertdialog");
  await asks.getByRole("button", { name: say("settings.providers.resetCodexConfirm") }).click();
  await shown(asks, { state: "detached" });
  await shown(failed.first(), { timeout: STEP_MS });
  // The settings are written one after another, so a write before this one is done after it.
  await page.evaluate(() => window.applycalm.changeSettings({ appearance: "dark" }));
  assert.ok(readSettings(made).includes(MODEL));
}

/** The traces go off with no fault left at the field, and only the last copy says how it went. */
async function tracesAndCopies(page: Page, made: Computer) {
  await openSettings(page, "advanced");
  const traces = parts(page, say);
  await traces.field.fill("");
  await traces.button("test").click();
  const fault = alert(page, "settings.traces.fault");
  await shown(fault);
  await traces.button("save").click();
  await traces.says("off");
  await shown(fault, { state: "detached" });

  await openSettings(page, "data");
  await holdsAnswer(page, made.folder, CHANNELS.copyDiagnostics, "made-up diagnostics");
  const copy = page.getByRole("button", { name: say("settings.data.copyDiagnostics") });
  await copy.click();
  await arrived(page);
  await fails(page, CHANNELS.copyDiagnostics);
  await heard(page, made);
  await copy.click();
  await shown(alert(page, "settings.data.copyFailed"), { timeout: STEP_MS });
  await givesAnswer(page, CHANNELS.copyDiagnostics);
  await heard(page, made);
  await arrived(page);
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await page.getByText(say("settings.data.copied"), { exact: true }).count(), 0);
}

void test("Settings keeps what is newer than a save, and says what failed", LIMIT, async () => {
  const made = computer("settings-fails");
  const app = await open(made);
  try {
    await customModels(app.page, made);
    await toolFields(app.page, made);
    await removedInVain(app.page, made);
    await codexReset(app.page, made);
    await tracesAndCopies(app.page, made);
  } finally {
    await app.close();
  }
});

void test(
  "in ar, the set-up says when a choice was not saved or a code not copied",
  LIMIT,
  async () => {
    const words = messagesOf("ar");
    const folder = newPerson("settings-fails-ar", "ar");
    hasTool(folder, "grok", false);
    const app = await startApp(
      folder,
      { language: "ar", appearance: "dark", setup: "welcome" },
      { main: LIMITS },
    );
    const { page } = app;
    try {
      await toAiStep(page, words);
      const card = await openCard(page, "grok", "Grok Build");
      const signIn = { name: words("settings.providers.signIn"), exact: true };
      await card.getByRole("button", signIn).click();
      await shown(card.getByText("ABCD-1234", { exact: true }), { timeout: STEP_MS });
      await fails(page, THREAD_CHANNELS.copyText);
      const copy = { name: words("settings.providers.tool.copyCode"), exact: true };
      await card.getByRole("button", copy).click();
      await shown(card.getByRole("alert").getByText(words("settings.outside.copyFailed")), {
        timeout: STEP_MS,
      });
      await attachmentShot(page, join(shots, "ar-code.png"));

      await fails(page, CHANNELS.changeSettings);
      const steps = page.getByRole("navigation", { name: words("setup.steps") });
      await steps.getByRole("button", { name: words("setup.step.cvs") }).click();
      await onStep(page, "setup/cvs", words("setup.cvs.title"));
      const failed = page
        .getByRole("alert")
        .getByText(words("settings.saveFailed"), { exact: true });
      await shown(failed, { timeout: STEP_MS });
      await steps.getByRole("button", { name: words("setup.step.welcome") }).click();
      await onStep(page, "setup", words("setup.welcome.title"));
      await shown(failed);
      await attachmentShot(page, join(shots, "ar-welcome.png"));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
