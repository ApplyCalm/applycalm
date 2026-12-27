// The agent a job search's new applications start with, on stand-ins that call no AI. Each
// application already there keeps its own (T3_FEATURES §8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { addedTo, addSearch } from "@applycalm/core/searches";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { pickAgent } from "./agent-menu.ts";
import {
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/search-agent");
mkdirSync(shots, { recursive: true });

const NAMES = { en: "Maps, remote", ar: "وظائف الخرائط عن بُعد" } as const;

/** One search that holds an application, on a computer that has Claude Code. */
async function seed(data: string, name: string): Promise<number> {
  const bin = join(providerRootOf(data), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  const workspace = join(data, "workspace");
  mkdirSync(workspace);
  const adding = Effect.gen(function* () {
    const search = yield* addSearch(name);
    return yield* addedTo(
      search,
      addApplication({
        company: "Kestrel Maps",
        roleTitle: "Map Editor",
        location: null,
        sourceUrl: "http://127.0.0.1:1/map-editor",
        status: "in_progress",
      }),
    );
  });
  return Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

const folder = (page: Page) => page.locator("[data-part=folder]").first();

async function openAgent(page: Page, say: Say) {
  await folder(page).locator("button[aria-expanded]").click({ button: "right" });
  await page
    .getByRole("dialog")
    .getByRole("option", { name: say("searches.agent"), exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: say("searches.agentTitle"), exact: true });
  await shown(dialog);
  return dialog;
}

/** Picks the High level in the open picker, which its button then names. */
async function pickHigh(page: Page, say: Say) {
  const name = say("settings.providers.effort.high");
  await page.locator("[data-part=agent-popup]").getByRole("radio", { name, exact: true }).click();
  const picker = page.getByRole("dialog").locator("[data-part=agent-picker]");
  await shown(picker.filter({ hasText: name }));
}

const agentOf = (page: Page, id: string) =>
  page.evaluate(async (job) => (await window.applycalm.getJob(job)).agent, id);

/** A pick in the message box is for that application, and the search keeps its own agent. */
async function picksAnother(page: Page, say: Say, words: Readonly<Record<string, string>>) {
  const search = await page.evaluate(async () => (await window.applycalm.listSearches())[0]?.id);
  await page.goto(`applycalm://app/index.html#workspace/new/${search ?? ""}`);
  await shown(page.getByText(say("training.cli", words)));
  await pickAgent(page, say("composer.ownCodex"));
  await shown(page.getByText(say("training.cli", words)), { state: "hidden" });
  // The line names the model that the search keeps as the menu does.
  const keeps = say("limits.withModel", { name: "Claude Code", model: "Opus" });
  const line = await page.locator("[data-part=search-agent]").innerText();
  assert.ok(line.includes(keeps), `The line reads "${line}"`);
  await send(page, say, "https://sample.example/jobs/8");
  assert.equal((await agentOf(page, shownId(page))).cli, undefined);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`a job search has an agent of its own in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const name = NAMES[language];
    const data = freshFolder(`search-agent-${language}`);
    const earlier = await seed(data, name);
    const app = await startApp(data, { language, appearance });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 768 });
      const dialog = await openAgent(page, say);
      await shown(dialog.getByText(say("searches.agentSettings")));
      const picker = dialog.locator("[data-part=agent-picker]");
      // The whole field opens the list, as every dropdown does.
      const widths = await picker.evaluate((one) => [
        one.getBoundingClientRect().width,
        one.closest("[data-part=agent-field]")?.getBoundingClientRect().width,
      ]);
      assert.equal(widths[0], widths[1]);
      await picker.click();
      const popup = page.locator("[data-part=agent-popup]");
      const opus = popup.getByRole("option").filter({ hasText: "Opus" });
      await shown(opus);
      await shown(popup.getByText(say("searches.agentApplies")));
      assert.equal(await popup.getByText(say("composer.nextTurn")).count(), 0);
      const list = popup.getByRole("listbox");
      const cut = await list.evaluate((one) => one.scrollHeight - one.clientHeight);
      assert.ok(cut <= 0, `The picker's list hides ${cut} px of its choices`);
      await page.screenshot({ path: join(shots, `${language}-pick.png`) });
      await opus.click();
      await shown(picker.filter({ hasText: "Claude Code" }));
      await pickHigh(page, say);
      await page.keyboard.press("Escape");
      await shown(popup, { state: "hidden" });
      await shown(dialog.getByText(say("searches.agentOwn")));
      await page.screenshot({ path: join(shots, `${language}-own.png`) });
      await dialog.getByRole("button", { name: say("searches.agentDone"), exact: true }).click();
      await shown(dialog, { state: "hidden" });

      // A new application in the search names that agent before anything is sent, and keeps it.
      await folder(page).locator("button[aria-expanded]").hover();
      await folder(page)
        .getByRole("button", { name: say("searches.newIn", { name }), exact: true })
        .click();
      const words = { name: "Claude Code", vendor: "Anthropic" };
      await shown(page.getByText(say("training.cli", words)));
      await page.screenshot({ path: join(shots, `${language}-new.png`) });
      await send(page, say, "https://sample.example/jobs/7");
      await shown(page.locator("[data-part=agent-picker]").filter({ hasText: "Claude Code" }));
      const added = shownId(page);
      const { model, effort } = await agentOf(page, added);
      assert.deepEqual([model, effort], ["claude/opus", "high"]);
      assert.equal((await agentOf(page, String(earlier))).cli, undefined);

      await picksAnother(page, say, words);

      // Back on the usual agent, the application that was started keeps the one it had.
      const again = await openAgent(page, say);
      await again.getByRole("button", { name: say("searches.agentReset"), exact: true }).click();
      await shown(again.getByText(say("searches.agentSettings")));
      assert.equal((await agentOf(page, added)).model, "claude/opus");
      const [search] = await page.evaluate(() => window.applycalm.listSearches());
      assert.equal(search?.ownAgent, false);
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
