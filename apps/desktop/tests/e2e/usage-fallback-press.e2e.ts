// The presses that give an application to the fallback agent: on one that started from words, which
// searches again with the new agent, and on a new one while the page can't tell yet who starts it or
// another agent takes the place of the one at its limit. Scripted agents, so no real limit is met.
//   bun apps/desktop/scripts/build.ts --test, then
//   bun apps/desktop/scripts/e2e.ts usage-fallback-press
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { LIMIT_CHANNELS } from "../../src/shared/limits.ts";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, providerRootOf, shown, STEP_MS, watchFront } from "./app.ts";
import { shownId, siteCard } from "./job-steps.ts";
import { endWords, inHours, limitedCodex, reachLimit, wayOf } from "./limit-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWERS, FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
// Made-up data only (AGENTS.md, rule 8).
const WORDS = "Orchard Lane, garden planner engineer";
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE = { ...OWN, cli: "claude", model: "claude/opus" } as const;
const WORK = { id: "codex-33333333-3333-4333-8333-333333333333", name: "Work" };
const SHARED = { ...OWN, account: WORK.id };
const say = messagesOf("en");
const NAMES = {
  codex: say("settings.providers.names.codex"),
  claude: say("settings.providers.names.claude"),
};

const open = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.hash = to;
  }, address);

/** Picks the fallback agent. The page reads the settings once, as it opens. */
async function picks(page: Page, fallback: typeof OWN | typeof CLAUDE | typeof SHARED) {
  await page.evaluate((to) => window.applycalm.changeSettings({ fallback: to }), fallback);
  await page.reload();
}

const notice = (page: Page) => page.locator("[data-part=stand-in]");

interface Of extends Pick<Parameters<typeof limitedCodex>[1], "shared"> {
  readonly finds?: string;
  readonly cliModel?: "claude/opus";
}

const sendIs = (page: Page, disabled: boolean) =>
  shown(page.getByRole("button", { name: say("composer.send"), exact: true, disabled }), {
    timeout: STEP_MS,
  });

/** Leaves the next questions of who starts a new application without an answer. */
const neverAnswers = (page: Page) =>
  page.evaluate(
    (words) => console.info(words),
    `${ANSWERS}${JSON.stringify({ channel: LIMIT_CHANNELS.standIn })}`,
  );

function limited(name: string, of: Of = {}) {
  const reset = inHours(3);
  const looks = { language: "en", appearance: "light", resetsAt: reset, form: FORM } as const;
  const app = limitedCodex(`fallback-press-${name}`, { ...looks, ...of });
  const bin = join(providerRootOf(app.userData), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  plantCli(bin, "grok");
  return { reset, start: app.start };
}

for (const [from, to, fallback, more] of [
  ["codex", "claude", CLAUDE, {}],
  ["claude", "codex", OWN, { cliModel: "claude/opus" }],
] as const)
  void test(`one press gives a search from words to the other agent (${from})`, LIMIT, async () => {
    const { reset, start } = limited(from, { finds: LINK, ...more });
    const app = await start();
    const { page } = app;
    try {
      await picks(page, fallback);
      await reachLimit(page, say, WORDS, endWords(say, "en", reset, NAMES[from]));
      await wayOf(page, say("limits.fallback", { name: NAMES[to] })).click();
      await siteCard(page, say, FORM);
      const used = await page.evaluate(async (id) => {
        const { runs } = await window.applycalm.getJob(id);
        return runs.map(({ events }) => {
          const agent = events.find((event) => event.kind === "agentUsed");
          return agent?.kind === "agentUsed" ? (agent.cli ?? "codex") : "none";
        });
      }, shownId(page));
      assert.deepEqual(new Set(used), new Set([from, to]));
      assert.equal(used.filter((one) => one === from).length, 1);
    } finally {
      await app.close();
    }
  });

void test(
  "the notice goes once the job search's own agent is not the one at its limit",
  LIMIT,
  async () => {
    const { reset, start } = limited("search");
    const app = await start();
    const { page } = app;
    try {
      await picks(page, CLAUDE);
      await reachLimit(page, say, LINK, endWords(say, "en", reset));
      const search = await page.evaluate(() => window.applycalm.addSearch("Maps, remote"));
      await open(page, `#workspace/new/${search}`);
      await shown(notice(page), { timeout: STEP_MS });
      const pick = { search, cli: "grok", model: "grok/grok-one" } as const;
      await page.evaluate(async (to) => {
        // The app takes a model its tool has listed.
        await window.applycalm.getCliModels({ provider: to.cli, fresh: true });
        await window.applycalm.pickSearchAgent(to);
      }, pick);
      await shown(notice(page), { state: "hidden" });
      const grok = {
        name: say("settings.providers.names.grok"),
        vendor: say("settings.providers.cli.vendors.grok"),
      };
      await shown(page.getByText(say("training.cli", grok)));
    } finally {
      await app.close();
    }
  },
);

void test("the usual agent chosen in one job search is not chosen in another", LIMIT, async () => {
  const { reset, start } = limited("anyway");
  const app = await start();
  const { page } = app;
  try {
    await picks(page, CLAUDE);
    await reachLimit(page, say, LINK, endWords(say, "en", reset));
    const search = await page.evaluate(() => window.applycalm.addSearch("Maps, remote"));
    const anyway = notice(page).getByRole("button", {
      name: say("limits.anyway", { name: NAMES.codex }),
      exact: true,
    });
    await open(page, "#workspace/new");
    await shown(anyway, { timeout: STEP_MS });
    await anyway.click();
    await shown(notice(page), { state: "hidden" });
    await open(page, `#workspace/new/${search}`);
    await shown(anyway, { timeout: STEP_MS });
    await anyway.click();
    await shown(notice(page), { state: "hidden" });
    // Back in the first, the choice made there still stands.
    await open(page, "#workspace/new");
    await sendIs(page, true);
    await shown(page.getByText(say("training.note")));
    assert.equal(await notice(page).count(), 0);
  } finally {
    await app.close();
  }
});

void test(
  "a fallback agent picked in Settings over a new application is waited for before Send",
  LIMIT,
  async () => {
    const { reset, start } = limited("picked");
    const app = await start();
    const { page } = app;
    try {
      await reachLimit(page, say, LINK, endWords(say, "en", reset));
      await open(page, "#workspace/new");
      await page.getByRole("textbox", { name: say("composer.label") }).fill(LINK);
      await sendIs(page, false);
      await neverAnswers(page);
      await open(page, "#settings/codex");
      const row = page.locator("[data-part=fallback-agent]");
      const picker = row.locator("[data-part=agent-picker]");
      await picker.click();
      const list = page.getByRole("dialog", { name: say("settings.fallback.label"), exact: true });
      await list.getByRole("option").filter({ hasText: "Opus" }).click();
      await shown(picker.filter({ hasText: NAMES.claude }));
      await page.keyboard.press("Escape");
      await shown(list, { state: "hidden" });
      await open(page, "#workspace/new");
      await sendIs(page, true);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an account in the folder of the default one is told to share its limit",
  LIMIT,
  async () => {
    const { start } = limited("shared", { shared: WORK });
    const app = await start();
    const { page } = app;
    try {
      await picks(page, SHARED);
      await open(page, "#settings/codex");
      const row = page.locator("[data-part=fallback-agent]");
      await shown(row.getByText(say("settings.fallback.same")), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test(
  "nothing is sent before the page knows who starts it, and a failed look lets it go",
  LIMIT,
  async () => {
    const { start } = limited("reading");
    const app = await start();
    const { page } = app;
    const box = page.getByRole("textbox", { name: say("composer.label") });
    try {
      await picks(page, CLAUDE);
      await neverAnswers(page);
      await open(page, "#applications");
      await shown(page.locator("[data-screen=applications]"));
      await open(page, "#workspace/new");
      await box.fill(LINK);
      await sendIs(page, true);
      await page.evaluate((words) => console.info(words), `${FAILS}${LIMIT_CHANNELS.standIn}`);
      await open(page, "#applications");
      await shown(page.locator("[data-screen=applications]"));
      await open(page, "#workspace/new");
      await sendIs(page, false);
      await page.getByRole("button", { name: say("composer.send"), exact: true }).click();
      await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
      assert.match(shownId(page), /^\d+$/u);
    } finally {
      await app.close();
    }
  },
);

void test("the app stayed in the background", neverInFront);
