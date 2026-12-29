// The agent of a new application, as its page tells it: a job search's own, one picked for this
// application alone, one at its limit, and a pick that is still being saved. Scripted agents and
// stand-ins for each tool, on made-up data (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts new-agent
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { startFormServer } from "../forms/server.ts";
import { agentPicker, browsed, pickAgent, toMessageBox } from "./agent-menu.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { endWords, inHours, limitedCodex, reachLimit, whenOf } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/new-agent");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const LOOKS = [
  ["en", "light", "Maps, remote"],
  ["ar", "dark", "وظائف الخرائط عن بُعد"],
] as const;
const LINK = forms.pageUrl("employer");
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const GROK = { ...OWN, cli: "grok", model: "grok/grok-one" } as const;

const open = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, address);

function plantTools(userData: string) {
  const bin = join(providerRootOf(userData), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "grok");
}

const box = (page: Page, say: Say) => page.getByRole("textbox", { name: say("composer.label") });
const sendButton = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.send"), exact: true });

const lineOf = (page: Page) => page.locator("[data-part=search-agent]");

/** A job search named `name` whose own agent is Claude Code's Opus. */
const addSearch = (page: Page, name: string) =>
  page.evaluate(async (words) => {
    // A pick is checked against the list the menu shows, which nothing has read yet.
    await window.applycalm.getCliModels({ provider: "claude" });
    const search = await window.applycalm.addSearch(words);
    const pick = { search, cli: "claude", model: "claude/opus" } as const;
    await window.applycalm.pickSearchAgent(pick);
    return search;
  }, name);

for (const [language, appearance, name] of LOOKS) {
  const say = messagesOf(language);
  const look = `${language}-${appearance}`;
  const claude = say("settings.providers.names.claude");
  const codex = say("settings.providers.names.codex");
  const grok = say("settings.providers.names.grok");
  const shot = (page: Page, what: string) =>
    attachmentShot(page, join(shots, `${look}-${what}.png`));

  /** The line before a pick, and the dialog it opens. */
  async function saysWhose(page: Page): Promise<string> {
    const line = lineOf(page);
    await shown(line.filter({ hasText: name }), { timeout: STEP_MS });
    await shown(agentPicker(page).filter({ hasText: claude }));
    await box(page, say).fill(LINK);
    await shot(page, "search-before");
    await line.getByRole("button", { name: say("start.changeAgent"), exact: true }).click();
    const dialog = page.getByRole("dialog", { name: say("searches.agentTitle"), exact: true });
    await shown(dialog);
    await dialog.getByRole("button", { name: say("searches.agentDone"), exact: true }).click();
    await shown(dialog, { state: "hidden" });
    return line.innerText();
  }

  /** A pick is for this application, and is there with the draft when the person comes back. */
  async function keepsPick(page: Page, search: string, before: string) {
    const line = lineOf(page);
    // The menu opens at the search's agent, so another provider's models are one press away.
    await pickAgent(page, "grok-two", { account: grok });
    await shown(line.filter({ hasText: claude }));
    const picked = await line.innerText();
    assert.notEqual(picked, before);
    await shot(page, "search-after");
    await open(page, "#applications");
    await shown(page.locator("[data-screen=applications]"));
    await open(page, `#workspace/new/${search}`);
    await shown(line);
    assert.equal(await line.innerText(), picked);
    assert.equal(await box(page, say).inputValue(), LINK);
    await shown(agentPicker(page).filter({ hasText: "grok-two" }));
    await shot(page, "search-back");
  }

  /** The agent picked is the one at its limit, so the page says until when, and who starts it. */
  async function saysLimit(page: Page, reset: Date) {
    await pickAgent(page, "Plain", { account: say("composer.ownCodex"), shows: "grok-one" });
    const { when } = whenOf(reset, language);
    const words = say("limits.standIn", { name: codex, when, fallback: grok });
    const notice = page.locator("[data-part=stand-in]");
    await shown(notice.getByText(words, { exact: true }), { timeout: STEP_MS });
    await shot(page, "limited-pick");
    await send(page, say, LINK);
    await shown(notice, { state: "hidden" });
    const { cli } = await page.evaluate(
      async (id) => (await window.applycalm.getJob(id)).agent,
      shownId(page),
    );
    assert.equal(cli, "grok");
  }

  /** While a pick is being saved, Send waits for it and the page says so. */
  async function holdsSend(page: Page) {
    await box(page, say).fill(LINK);
    await shown(sendButton(page, say).and(page.locator(":enabled")));
    const held = JSON.stringify({ channel: CHANNELS.pickNewAgent });
    await page.evaluate((said) => console.info(said), `${ANSWERS}${held}`);
    await agentPicker(page).click();
    const popup = page.locator("[data-part=agent-popup]");
    await popup.getByRole("option").filter({ hasText: "Haiku" }).click();
    await shown(page.getByTitle(say("start.agentSaving"), { exact: true }));
    assert.ok(await sendButton(page, say).isDisabled());
    await page.keyboard.press("Escape");
    await shot(page, "saving");
  }

  void test(`a new application says whose agent starts it (${look})`, LIMIT, async () => {
    const reset = inHours(3);
    const form = forms.pageUrl("greenhouse");
    const looks = { language, appearance, resetsAt: reset, form };
    const limited = limitedCodex(`new-agent-${look}`, looks);
    plantTools(limited.userData);
    const app = await limited.start();
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await reachLimit(page, say, LINK, endWords(say, language, reset));
      await page.evaluate((to) => window.applycalm.changeSettings({ fallback: to }), GROK);
      const search = await addSearch(page, name);
      await page.reload();
      await open(page, `#workspace/new/${search}`);
      const before = await saysWhose(page);
      await keepsPick(page, search, before);
      await saysLimit(page, reset);
      // The application has the pick now, so the next one in the search starts with its own agent.
      await open(page, `#workspace/new/${search}`);
      await shown(lineOf(page));
      assert.equal(await lineOf(page).innerText(), before);
      await holdsSend(page);
    } finally {
      await app.close();
    }
  });

  void test(
    `Settings and a missing Codex lead on from the agent menu (${look})`,
    LIMIT,
    async () => {
      const userData = freshFolder(`new-agent-missing-${look}`);
      plantTools(userData);
      const codexPath = join(userData, "no-codex-here");
      const app = await startApp(userData, { language, appearance, codexPath });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await open(page, "#settings/claude");
        await toMessageBox(page, say, claude);
        const popup = page.locator("[data-part=agent-popup]");
        await shown(popup.getByRole("option").filter({ hasText: "Opus" }));
        // Nothing is picked for the person.
        const settings = await page.evaluate(
          async () => (await window.applycalm.getSettings()).settings,
        );
        assert.equal(settings.cliModel, undefined);
        await shot(page, "menu-from-settings");
        await popup
          .locator("[data-part=agent-providers]")
          .getByRole("button", { name: say("composer.ownCodex"), exact: true })
          .click();
        await shown(
          browsed(page).and(page.getByRole("button", { name: say("composer.ownCodex") })),
        );
        await shown(popup.getByText(say("composer.codexMissing")));
        assert.equal(await popup.getByText(say("composer.modelsFailed")).count(), 0);
        await shot(page, "codex-missing");
        const install = say("run.fix.install", { name: codex });
        await popup.getByRole("link", { name: install, exact: true }).click();
        await shown(
          page.locator("[data-part=provider-detail]").getByRole("heading", { name: codex }),
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("a search that could not be removed keeps the agent picked in it", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("new-agent-kept");
  plantTools(userData);
  const main = join(import.meta.dirname, "limit-main.ts");
  const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
  const { page } = app;
  try {
    await setPageSize(page, { width: 1280, height: 800 });
    const search = await addSearch(page, "Maps, remote");
    await page.reload();
    await open(page, `#workspace/new/${search}`);
    await pickAgent(page, "grok-two", { account: say("settings.providers.names.grok") });
    await shown(agentPicker(page).filter({ hasText: "grok-two" }));
    await page.evaluate((words) => console.info(words), `${FAILS}${CHANNELS.removeSearch}`);
    const folder = page.locator("button[aria-expanded]").filter({ hasText: "Maps, remote" });
    await folder.click({ button: "right" });
    await page
      .getByRole("dialog")
      .getByRole("option", { name: say("searches.remove"), exact: true })
      .click();
    const ask = page.getByRole("alertdialog");
    await ask.getByRole("button", { name: say("searches.removeYes"), exact: true }).click();
    await shown(ask, { state: "hidden" });
    await shown(page.getByRole("alert").filter({ hasText: "Maps, remote" }), { timeout: STEP_MS });
    assert.match(await agentPicker(page).innerText(), /grok-two/);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
