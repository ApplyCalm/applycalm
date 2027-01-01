// Add provider's steps, an added account that runs in a folder of its own, and the models the
// person types, on stand-ins that call no AI.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts provider-accounts
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { CLAUDE_WORK } from "../../src/renderer/preview/data/setups.ts";
import { pickAgent, runsRow, toMessageBox } from "./agent-menu.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { type Computer, computer, hold, open, release, until } from "./held-tools.ts";
import { send, shownId, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { settingsOf } from "./open-link-steps.ts";
import { look, pageOf, press, readSettings, saved, say } from "./own-setup-steps.ts";
import { detailOf } from "./provider-steps.ts";

after(watchFront());

const focused = (page: Page) => page.locator(":focus");
const addButton = (page: Page, words: Say = say) =>
  page
    .locator("[data-part=providers]")
    .getByRole("button", { name: words("settings.providers.addProvider"), exact: true });
const dialogOf = (page: Page, words: Say = say) =>
  page.getByRole("dialog", { name: words("settings.providers.addProvider") });
const inDialog = (page: Page, name: string) =>
  dialogOf(page).getByRole("button", { name, exact: true });
const nameField = (page: Page, words: Say = say) =>
  dialogOf(page, words).getByRole("textbox", {
    name: words("settings.providers.accountNameLabel"),
  });
const titled = (page: Page, name: string, provider: "claude" | "codex" = "claude", words = say) =>
  detailOf(page).getByRole("heading", {
    name: words("settings.providers.accountTitle", {
      provider: words(`settings.providers.names.${provider}`),
      name,
    }),
    exact: true,
  });
const advanced = (page: Page, words = say) =>
  dialogOf(page, words).getByRole("button", { name: words("settings.providers.wizard.advanced") });
const custom = (page: Page) => detailOf(page).locator("[data-part=custom-models]");
const modelField = (page: Page) =>
  custom(page).getByRole("textbox", { name: say("settings.customModels.field") });

/** Adds a Claude Code called Research, which keeps itself in `home`. */
async function addResearch(page: Page, home: string) {
  await addButton(page).click();
  const claude = say("settings.providers.names.claude");
  await dialogOf(page).getByRole("radio", { name: claude }).click();
  await inDialog(page, say("settings.providers.wizard.next")).click();
  await nameField(page).fill("Research");
  await inDialog(page, say("settings.providers.wizard.next")).click();
  const folder = dialogOf(page).getByRole("textbox", { name: say("settings.providers.homeRow") });
  await folder.fill(home);
  await inDialog(page, say("settings.providers.addProvider")).click();
  await shown(dialogOf(page), { state: "hidden" });
}

/** Types a model Claude Code doesn't list, and calls it Long context. */
async function addModel(page: Page) {
  await shown(detailOf(page).locator("[data-part=menu-models]"));
  await modelField(page).fill("opus");
  await modelField(page).press("Enter");
  await shown(custom(page).getByText(say("settings.customModels.listed")));
  await modelField(page).fill("made-up-model");
  await modelField(page).press("Enter");
  const row = custom(page).getByRole("listitem");
  await shown(row.filter({ hasText: "made-up-model" }));
  await shown(modelField(page).and(focused(page)));
  assert.equal(await modelField(page).inputValue(), "");
  const pencil = say("settings.customModels.edit", { model: "made-up-model" });
  await custom(page).getByRole("button", { name: pencil }).click();
  const name = custom(page).getByRole("textbox", { name: say("settings.customModels.name") });
  await shown(name.and(focused(page)));
  await name.fill("Long context");
  await name.press("Enter");
  await shown(row.filter({ hasText: "Long context" }).filter({ hasText: "made-up-model" }));
  const renamed = say("settings.customModels.edit", { model: "Long context" });
  await shown(custom(page).getByRole("button", { name: renamed }).and(focused(page)));
}

/** Picks the account's typed model on the page of a new application, and sends the job's link. */
async function runOnIt(page: Page, account: string) {
  await page.goto(`applycalm://app/index.html#settings/claude/${account}`);
  await shown(titled(page, "Research"));
  await toMessageBox(page, say, "Research");
  await pickAgent(page, "Long context", { account: "Research" });
  await page.goto(`applycalm://app/index.html#settings/claude/${account}`);
  await shown(runsRow(page).getByText(say("settings.providers.runsThis")));
  await page.goto("applycalm://app/index.html#workspace/new");
  await send(page, say, "https://sample.example/jobs/7");
  const picker = page.locator("[data-part=agent-picker]");
  await shown(picker.filter({ hasText: "Long context" }));
  await picker.click();
  const popup = page.locator("[data-part=agent-popup]");
  await popup
    .locator("[data-part=agent-providers]")
    .getByRole("button", { name: /Research/ })
    .click();
  await shown(popup.getByRole("option").filter({ hasText: "Long context" }));
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
}

// The runs start the stand-ins, and not the harness the other tests script.
const RUNS_TOOLS = { APPLYCALM_FAKE_HARNESS: "" } as const;

const accountOf = (made: Computer): string => {
  const { setups = [] } = JSON.parse(readSettings(made));
  return String(setups[0]?.id);
};

void test(
  "an added account runs in its own folder on a model the person typed, until it is removed",
  LIMIT,
  async () => {
    const made = computer("added-account");
    const home = join(made.folder, "claude-research");
    mkdirSync(home);
    const app = await open(made, look, undefined, RUNS_TOOLS);
    const { page } = app;
    try {
      await openSettings(page, "providers");
      await addResearch(page, home);
      await shown(titled(page, "Research").and(focused(page)));
      await saved(made, home);
      await addModel(page);
      await saved(made, "Long context");
      // The provider's own setup lists no model typed for another.
      await pageOf(page, "claude");
      await shown(modelField(page));
      assert.equal(await custom(page).getByRole("listitem").count(), 0);
      await runOnIt(page, accountOf(made));
      const given = (file: string) => readFileSync(join(made.real, file), "utf8");
      const began = () => existsSync(join(made.real, "run-env")) && given("run-env").endsWith("}");
      await until("the run starts", began);
      const calls = given("calls").trim().split("\n");
      assert.ok(
        calls.some((call) => call.includes('"--model","made-up-model"')),
        calls.at(-1),
      );
      assert.equal(JSON.parse(given("run-env")).CLAUDE_CONFIG_DIR, home);
      const { agent } = await page.evaluate(
        async (id) => window.applycalm.getJob(id),
        shownId(page),
      );
      assert.equal(agent.model, "claude/made-up-model");
      assert.equal(agent.account, accountOf(made));
      // The stand-in's turn waits for more words, as Claude Code's does.
      await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
      await shown(stopNote(page, say));
      await page.goto(`applycalm://app/index.html#settings/claude/${agent.account}`);
      await shown(titled(page, "Research"));
      await press(page, say("settings.providers.removeAccount")).click();
      const asks = page.getByRole("alertdialog");
      await asks.getByRole("button", { name: say("remove.confirm") }).click();
      await until("the account is gone", () => !readSettings(made).includes("Research"));
      await shown(
        detailOf(page).getByRole("heading", {
          name: say("settings.providers.names.claude"),
          exact: true,
        }),
      );
      assert.ok(existsSync(home));
    } finally {
      await app.close();
    }
  },
);

void test(
  "a typed model can be removed, but not while new applications start with it",
  LIMIT,
  async () => {
    const made = computer("custom-default");
    const app = await open(made, look);
    const { page } = app;
    const remove = say("settings.customModels.remove", { model: "made-up-model" });
    try {
      await openSettings(page, "providers");
      const detail = await pageOf(page, "claude");
      await shown(detail.locator("[data-part=menu-models]"));
      await modelField(page).fill("made-up-model");
      await custom(page)
        .getByRole("button", { name: say("settings.customModels.add") })
        .click();
      await saved(made, "claude/made-up-model");
      const pick = async (name: string) => {
        await page.goto("applycalm://app/index.html#workspace/new");
        await pickAgent(page, name);
        await page.goto("applycalm://app/index.html#settings/claude");
        await shown(runsRow(page).getByText(say("settings.providers.runsThis")));
      };
      await pick("made-up-model");
      const cross = custom(page).getByRole("button", { name: remove });
      await shown(cross.and(page.locator("[aria-disabled=true]")));
      await shown(custom(page).getByText(say("settings.customModels.startsWhy")));
      await pick("Opus");
      await cross.and(page.locator("[aria-disabled=false]")).click();
      await until("the model is gone", () => !readSettings(made).includes("made-up-model"));
      await shown(custom(page).getByRole("listitem"), { state: "hidden" });
      await shown(modelField(page).and(focused(page)));
    } finally {
      await app.close();
    }
  },
);

for (const [tool, id] of [
  ["claude", "claude/made-up-model"],
  ["pi", "openai/made-up-model"],
] as const)
  void test(`the picker calls a model of ${tool} what the person does`, LIMIT, async () => {
    const made = computer(`named-${tool}`);
    hold(made, tool, "models");
    const app = await open(made, look, {
      [tool === "pi" ? "piModel" : "cliModel"]: id,
      tools: { [tool]: { models: [{ id, name: "Long context" }] } },
    });
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#workspace/new");
      await send(page, say, "https://sample.example/jobs/7");
      const picker = page.locator("[data-part=agent-picker]");
      await shown(picker.filter({ hasText: "Long context" }));
      await picker.click();
      const options = page.locator("[data-part=agent-popup]").getByRole("option");
      const row = options.filter({ hasText: "Long context" });
      await shown(row);
      release(made, tool, "models");
      await until("the tool's own models are there", async () => (await options.count()) > 2);
      await shown(row);
      assert.equal(await options.filter({ hasText: "made-up-model" }).count(), 0);
      await shown(picker.filter({ hasText: "Long context" }));
    } finally {
      await app.close();
    }
  });

void test("Add provider's steps keep the focus and what is typed", LIMIT, async () => {
  const made = computer("add-steps");
  const { page, close } = await open(made, look);
  try {
    await openSettings(page, "providers");
    const before = settingsOf(made.folder);
    await addButton(page).click();
    await shown(dialogOf(page).getByRole("radio", { checked: true }).and(focused(page)));
    await dialogOf(page)
      .getByRole("radio", { name: say("settings.providers.names.grok") })
      .click();
    await inDialog(page, say("settings.providers.wizard.next")).click();
    await shown(nameField(page).and(focused(page)));
    assert.equal(await nameField(page).inputValue(), say("settings.providers.accountNameDefault"));
    await nameField(page).fill("");
    await nameField(page).press("Enter");
    await shown(dialogOf(page).getByText(say("settings.providers.wizard.nameMissing")));
    await nameField(page).fill("Research");
    await nameField(page).press("Enter");
    const path = dialogOf(page).getByRole("textbox", { name: say("settings.providers.pathLabel") });
    const folder = dialogOf(page).getByRole("textbox", { name: say("settings.providers.homeRow") });
    await shown(folder.and(focused(page)));
    assert.equal(await path.isVisible(), false);
    await advanced(page).click();
    await shown(path);
    // Nothing typed here is saved until the account is added.
    const grok = { name: say("settings.providers.names.grok") };
    const saves = dialogOf(page).getByText(say("settings.providers.own.variablesHelp", grok));
    assert.equal(await saves.count(), 0);
    await path.fill("/made-up/grok");
    await inDialog(page, say("settings.providers.wizard.back")).click();
    assert.equal(settingsOf(made.folder), before);
    assert.equal(await nameField(page).inputValue(), "Research");
    await inDialog(page, say("settings.providers.wizard.next")).click();
    assert.equal(await path.inputValue(), "/made-up/grok");
    // Another provider's step starts closed, though Grok's Advanced was opened.
    const goes = async (step: "back" | "next") => {
      for (const _ of [1, 2])
        await inDialog(page, say(`settings.providers.wizard.${step}`)).click();
    };
    const pick = (name: string) => dialogOf(page).getByRole("radio", { name }).click();
    await goes("back");
    await pick(say("settings.providers.names.claude"));
    await goes("next");
    await shown(folder.and(focused(page)));
    assert.equal(await path.isVisible(), false);
    await page.keyboard.press("Escape");
    await shown(dialogOf(page), { state: "hidden" });
    await shown(addButton(page).and(focused(page)));
    assert.equal(settingsOf(made.folder), before);
  } finally {
    await close();
  }
});

void test("a new Codex account goes on to its sign-in", LIMIT, async () => {
  const made = computer("add-codex");
  const app = await open(made, look);
  const { page } = app;
  try {
    await openSettings(page, "providers");
    await addButton(page).click();
    await inDialog(page, say("settings.providers.wizard.next")).click();
    await nameField(page).fill("Research");
    await inDialog(page, say("settings.providers.wizard.next")).click();
    await inDialog(page, say("settings.providers.continueAdd")).click();
    const signIn = page.getByRole("dialog", { name: "Research" });
    await shown(signIn.getByRole("button", { name: say("settings.providers.signIn") }));
    await until("the focus is in the dialog", () =>
      page.evaluate(() => document.activeElement?.closest("[role=dialog]") != null),
    );
    await signIn.getByRole("button", { name: say("settings.providers.finishLater") }).click();
    await shown(signIn, { state: "hidden" });
    await shown(titled(page, "Research", "codex").and(focused(page)));
    await saved(made, "Research");
  } finally {
    await app.close();
  }
});

// Pictures of the pages and the steps in each language and look, at the usual and smallest size.
const shots = join(import.meta.dirname, "../../dist/e2e/provider-accounts");

/** In the page: each part of a dialog that its scrolling part cuts off, or scrolls sideways to. */
function cutSideways(dialog: Element): string[] {
  const scrolls = [...dialog.querySelectorAll("div")].filter(
    (one) => getComputedStyle(one).overflowY === "auto",
  );
  if (scrolls.length === 0) return ["The dialog has no scrolling part."];
  const cut = scrolls.flatMap((scrolling) => {
    const { left, right } = scrolling.getBoundingClientRect();
    return [...scrolling.querySelectorAll("*")].filter((part) => {
      const at = part.getBoundingClientRect();
      // A radio's own input is unseen and fixed to the window, so nothing here can cut it off.
      const drawn = part.checkVisibility() && getComputedStyle(part).position !== "fixed";
      return drawn && (at.left < left - 0.5 || at.right > right + 0.5);
    });
  });
  return cut.map((part) => part.outerHTML.slice(0, 160));
}

const nothingCut = async (dialog: Locator) =>
  assert.deepEqual(await dialog.evaluate(cutSideways), []);

/** In the page: each line of a custom model that starts elsewhere than the model's name does. */
function startsElsewhere(row: Element): string[] {
  return [...row.querySelectorAll("li")].flatMap((model) => {
    const startOf = (line: Element) => {
      const words = document.createRange();
      words.selectNodeContents(line);
      const { left, right } = words.getBoundingClientRect();
      return getComputedStyle(model).direction === "rtl" ? right : left;
    };
    const lines = [...model.querySelectorAll("bdi")];
    const starts = lines.map(startOf);
    return lines
      .filter((_line, index) => Math.abs((starts[index] ?? 0) - (starts[0] ?? 0)) > 1)
      .map((line) => line.innerText);
  });
}

/** Opens Add provider's dialog on a preview page, and takes a picture of each of its steps. */
async function stepShots(page: Page, words: Say, name: string) {
  const next = dialogOf(page, words).getByRole("button", {
    name: words("settings.providers.wizard.next"),
  });
  await addButton(page, words).click();
  const claude = words("settings.providers.names.claude");
  await dialogOf(page, words).getByRole("radio", { name: claude }).click();
  await shown(next);
  await page.screenshot({ path: join(shots, `${name}-step-1.png`) });
  await next.click();
  await shown(nameField(page, words));
  await page.screenshot({ path: join(shots, `${name}-step-2.png`) });
  await nothingCut(dialogOf(page, words));
  await next.click();
  await shown(dialogOf(page, words).locator("[data-part=tool-home]"));
  await page.screenshot({ path: join(shots, `${name}-step-3.png`) });
  await nothingCut(dialogOf(page, words));
  await advanced(page, words).click();
  await shown(dialogOf(page, words).locator("[data-part=location]"));
  await page.screenshot({ path: join(shots, `${name}-advanced.png`) });
  await nothingCut(dialogOf(page, words));
  await page.keyboard.press("Escape");
  await shown(dialogOf(page, words), { state: "hidden" });
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const)
    void test(
      `added accounts and Add provider pass the design review in ${language}, ${appearance}`,
      LIMIT,
      async () => {
        mkdirSync(shots, { recursive: true });
        const words = messagesOf(language);
        const folder = freshFolder(`accounts-${language}-${appearance}`);
        const app = await startApp(folder, { language, appearance });
        const { page } = app;
        try {
          for (const size of [
            { width: 1280, height: 800 },
            { width: 960, height: 640 },
          ]) {
            const name = `${language}-${appearance}-${size.width}`;
            await setPageSize(page, size);
            await openScreen(page, `settings/claude/${CLAUDE_WORK}`);
            await shown(titled(page, "Work", "claude", words));
            await page.screenshot({ path: join(shots, `${name}-page.png`) });
            const row = custom(page);
            await row.scrollIntoViewIfNeeded();
            await row.getByRole("button").first().click();
            await shown(row);
            await page.screenshot({ path: join(shots, `${name}-models.png`) });
            assert.equal(await row.locator("li bdi").count(), 3);
            assert.deepEqual(await row.evaluate(startsElsewhere), []);
            await openScreen(page, "settings/claude/setups");
            await stepShots(page, words, name);
          }
        } finally {
          await app.close();
        }
      },
    );
