// The fallback agent: off until the person picks one in Settings, named with who gets the details
// before a new application goes to it, and offered on one that ended at the usage limit. Scripted
// agents and a stand-in for Claude Code, so no real limit is met.
//   bun apps/desktop/scripts/build.ts --test, then
//   bun apps/desktop/scripts/e2e.ts usage-fallback
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { LIMIT_CHANNELS } from "../../src/shared/limits.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, providerRootOf, shown, STEP_MS, watchFront } from "./app.ts";
import { send, shownId, siteCard } from "./job-steps.ts";
import {
  endWords,
  inHours,
  limitedCodex,
  limitShots,
  openAnew,
  reachLimit,
  wayOf,
  whenOf,
} from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWERS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/usage-fallback");
rmSync(shots, { recursive: true, force: true });
const LOOKS = [
  ["en", "light"],
  ["ar", "dark"],
] as const;
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE = { ...OWN, cli: "claude", model: "claude/opus" } as const;
const GROK = { ...OWN, cli: "grok", model: "grok/sample" } as const;
const MISTRAL = { ...OWN, openCode: true, model: "mistral/sample" } as const;
const WORDS = "Orchard Lane, garden planner engineer";

const open = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, address);

const agentOf = (page: Page, id: string) =>
  page.evaluate(async (job) => (await window.applycalm.getJob(job)).agent, id);

const picks = (page: Page, fallback: typeof CLAUDE | typeof GROK | typeof MISTRAL) =>
  page.evaluate((to) => window.applycalm.changeSettings({ fallback: to }), fallback);

const notice = (page: Page) => page.locator("[data-part=stand-in]");

const names = (say: Say) => ({
  codex: say("settings.providers.names.codex"),
  claude: say("settings.providers.names.claude"),
  grok: say("settings.providers.names.grok"),
});

/** Picks Claude Code's Opus as the fallback agent in Settings, where there was none. */
async function pickInSettings(page: Page, say: Say, look: string) {
  await open(page, "#settings/codex");
  const row = page.locator("[data-part=fallback-agent]");
  const picker = row.locator("[data-part=agent-picker]");
  await shown(picker.filter({ hasText: say("settings.fallback.none") }), { timeout: STEP_MS });
  assert.equal(await row.getByRole("button").count(), 1);
  await limitShots(page, shots, `${look}-fallback-none`, row);
  const label = say("settings.fallback.label");
  await shown(row.getByRole("button", { name: label }));
  await picker.click();
  const popup = page.getByRole("dialog", { name: label, exact: true });
  await shown(popup.getByText(say("settings.fallback.applies")));
  // Who gets the details is named for Codex too, whose models the list shows with the others'.
  await shown(popup.getByText(say("settings.providers.codexSharing")));
  const opus = popup.getByRole("option").filter({ hasText: "Opus" });
  await shown(opus, { timeout: STEP_MS });
  // Nothing is picked yet, so nothing is ticked and there are no levels to choose.
  assert.equal(await popup.locator("[role=option][aria-selected=true]").count(), 0);
  assert.equal(await popup.locator("[data-part=agent-efforts]").count(), 0);
  await limitShots(page, shots, `${look}-fallback-list`, row);
  // The default agent itself can be picked, and the page says why that helps nobody.
  await popup.getByRole("option").filter({ hasText: "Plain" }).click();
  await shown(row.getByText(say("settings.fallback.same")));
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
  await limitShots(page, shots, `${look}-fallback-same`, row);
  await picker.click();
  await opus.click();
  await shown(picker.filter({ hasText: names(say).claude }));
  await page.keyboard.press("Escape");
  await shown(popup, { state: "hidden" });
  await shown(row.getByText(say("settings.fallback.same")), { state: "hidden" });
  await limitShots(page, shots, `${look}-fallback-picked`, row);
}

/** The words a screen reader says of the message box after its name. */
const boxSays = (page: Page, say: Say) =>
  page
    .getByRole("textbox", { name: say("composer.label") })
    .evaluate((box) =>
      (box.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent),
    );

/** The words of the button that lies under the middle of `spot`. */
const buttonAt = (page: Page, spot: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.innerText, spot);

/** What the tests of one look share: its words, and the app on a Codex that meets its limit. */
function inLook([language, appearance]: (typeof LOOKS)[number]) {
  const look = `${language}-${appearance}`;
  const say = messagesOf(language);
  const { claude } = names(say);
  const recipient = { name: claude, vendor: say("settings.providers.cli.vendors.claude") };

  const started = async (name: string, reset: Date, finds?: string) => {
    const of = { resetsAt: reset, form: FORM, ...(finds === undefined ? {} : { finds }) };
    const looks = { language, appearance, ...of } as const;
    const limited = limitedCodex(`fallback-${name}-${look}`, looks);
    const bin = join(providerRootOf(limited.userData), "bin");
    mkdirSync(bin, { recursive: true });
    plantCli(bin, "claude");
    plantCli(bin, "grok");
    return limited.start();
  };
  return { language, look, say, claude, recipient, started };
}

for (const at of LOOKS) {
  const { language, look, say, claude, recipient, started } = inLook(at);
  const { codex } = names(say);

  void test(`a new application names the fallback agent first (${look})`, LIMIT, async () => {
    const reset = inHours(3);
    const app = await started("new", reset);
    const { page } = app;
    try {
      await reachLimit(page, say, LINK, endWords(say, language, reset));
      // Off by default: nothing stands in, and the end offers no other agent by name.
      assert.equal(await page.locator("[data-part=limit-fallback]").count(), 0);
      await open(page, "#workspace/new");
      await shown(page.getByText(say("start.title")));
      assert.equal(await page.evaluate(() => window.applycalm.standIn({ search: null })), null);
      assert.equal(await notice(page).count(), 0);
      await pickInSettings(page, say, look);
      await open(page, "#workspace/new");
      const { when, point } = whenOf(reset, language);
      const words = say("limits.standIn", { name: codex, when, fallback: claude });
      await shown(notice(page).getByText(words, { exact: true }), { timeout: STEP_MS });
      await shown(notice(page).getByText(say("training.cli", recipient), { exact: true }));
      await shown(notice(page).getByText(say("limits.anywayWaits", { name: codex, point })));
      const goesTo = say("composer.toVendor", recipient);
      await shown(page.getByText(goesTo, { exact: true }));
      const [first, last] = await boxSays(page, say);
      assert.deepEqual([first, last], [`${words}${say("training.cli", recipient)}`, goesTo]);
      await limitShots(page, shots, `${look}-fallback-new`, notice(page));
      await notice(page)
        .getByRole("button", { name: say("limits.anyway", { name: codex }), exact: true })
        .click();
      await shown(notice(page), { state: "hidden" });
      const box = page.getByRole("textbox", { name: say("composer.label") });
      await shown(box.and(page.locator(":focus")));
      await shown(page.getByText(say("training.note")));
      assert.deepEqual(await boxSays(page, say), [say("composer.toProvider")]);
      // The choice was for that visit of the page.
      await open(page, "#applications");
      await shown(page.locator("[data-screen=applications]"));
      await open(page, "#workspace/new");
      await shown(notice(page), { timeout: STEP_MS });
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      const { cli, model } = await agentOf(page, shownId(page));
      assert.deepEqual([cli, model], ["claude", "claude/opus"]);
    } finally {
      await app.close();
    }
  });

  void test(`an ended application goes on with the agent it names (${look})`, LIMIT, async () => {
    const reset = inHours(3);
    const app = await started("ended", reset);
    const { page } = app;
    try {
      await picks(page, GROK);
      const id = await reachLimit(page, say, LINK, endWords(say, language, reset));
      const grok = wayOf(page, say("limits.fallback", { name: names(say).grok }));
      await shown(grok);
      // By itself the application changes nothing.
      assert.equal((await agentOf(page, id)).cli, undefined);
      await picks(page, CLAUDE);
      // At the smallest size the line that is added has the least room (limitShots).
      await limitShots(page, shots, `${look}-fallback-before`);
      const place = await grok.boundingBox();
      assert.ok(place);
      const pointer = { x: place.x + place.width / 2, y: place.y + place.height / 2 };
      await page.mouse.click(pointer.x, pointer.y);
      const next = say("limits.fallback", { name: claude });
      const changed = say("limits.fallbackNow", { agent: claude, button: next });
      await shown(page.getByRole("alert").getByText(changed, { exact: true }));
      await shown(wayOf(page, next));
      // A second press there must not start the wait, which stands over it.
      assert.equal(await buttonAt(page, pointer), next);
      assert.equal((await agentOf(page, id)).cli, undefined);
      // In the next size another button would lie under the pointer, and show itself pointed at.
      await page.mouse.move(0, 0);
      await limitShots(page, shots, `${look}-fallback-changed`);
      await openAnew(page, id);
      await shown(page.getByText(say("limits.takesOver", recipient), { exact: true }));
      await limitShots(page, shots, `${look}-fallback-offered`);
      await wayOf(page, next).click();
      await siteCard(page, say, FORM);
      assert.equal((await agentOf(page, id)).cli, "claude");
    } finally {
      await app.close();
    }
  });
}

{
  const { language, look, say, recipient, started } = inLook(LOOKS[1]);

  void test(
    `a search names TinyFish before OpenCode goes on with it (${look})`,
    LIMIT,
    async () => {
      const reset = inHours(3);
      const app = await started("search", reset, LINK);
      const { page } = app;
      try {
        await picks(page, MISTRAL);
        await reachLimit(page, say, WORDS, endWords(say, language, reset));
        const name = say("settings.providers.names.opencode");
        await shown(wayOf(page, say("limits.fallback", { name })));
        const told = say("limits.takesOverSearching", { name, vendor: "mistral" });
        assert.match(told, /TinyFish/u);
        await shown(page.getByText(told, { exact: true }));
        await limitShots(page, shots, `${look}-fallback-search`);
        // Claude Code looks for the job with its own search.
        await picks(page, CLAUDE);
        await page.reload();
        await shown(page.getByText(say("limits.takesOver", recipient), { exact: true }));
      } finally {
        await app.close();
      }
    },
  );

  void test(`Codex as the fallback agent is named with who gets it (${look})`, LIMIT, async () => {
    const reset = inHours(3);
    const app = await started("codex", reset);
    const { page } = app;
    try {
      const answer = {
        agent: { ...CLAUDE, accountName: null },
        fallback: { ...OWN, accountName: null },
        resetsAt: reset.toISOString(),
      };
      const made = JSON.stringify({ channel: LIMIT_CHANNELS.standIn, answer });
      await page.evaluate((words) => console.info(words), `${ANSWERS}${made}`);
      await picks(page, CLAUDE);
      await open(page, "#applications");
      await open(page, "#workspace/new");
      await page.reload();
      await shown(notice(page).getByText(say("limits.codexSends", { name: names(say).codex })), {
        timeout: STEP_MS,
      });
      await shown(notice(page).getByRole("link", { name: say("training.link"), exact: true }));
      // The refusal is the only button, so nothing else asks to be pressed first.
      assert.equal(await notice(page).getByRole("button").count(), 1);
      await limitShots(page, shots, `${look}-fallback-codex`, notice(page));
    } finally {
      await app.close();
    }
  });
}

void test("the app stayed in the background", neverInFront);
