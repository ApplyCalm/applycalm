// The list of providers, the page's header and its status row say the same of each tool's sign-in,
// as the owner asked on 2026-12-31, on stand-in tools.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, setPageSize, shown, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import {
  comeBack,
  computer,
  fails,
  type HeldTool,
  hold,
  open,
  release,
  releaseSoFar,
  timesAsked,
  until,
  upgrade,
  works,
} from "./held-tools.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf, rowOf, select } from "./provider-steps.ts";

after(watchFront());
const shots = join(import.meta.dirname, "../../dist/e2e/provider-ready");
mkdirSync(shots, { recursive: true });

type Word = "ready" | "signedOut" | "notSetUp" | "found" | "checking";

const row = (page: Page, say: Say, tool: HeldTool, word: Word) =>
  rowOf(page, say, tool).getByText(say(`settings.providers.status.${word}`), { exact: true });

const header = (page: Page, say: Say, word: Word) =>
  detailOf(page)
    .locator("div:has(> h3)")
    .getByText(say(`settings.providers.status.${word}`), { exact: true });

const statusRow = (page: Page, words: string) =>
  detailOf(page).locator("[data-part=status]").getByText(words, { exact: true });

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`the list and each page agree on a tool's sign-in in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const made = computer(`ready-${language}`);
    writeFileSync(join(made.real, "kiro-signed-out"), "");
    fails(made, "grok", "models");
    rmSync(join(made.real, "connected"));
    const app = await open(made, { language, appearance });
    const { page } = app;
    const name = (tool: "claude" | "antigravity" | "kiro" | "grok" | "pi") =>
      say(`settings.providers.names.${tool}`);
    const state = (key: "ready" | "signedOut" | "signInUnread", tool: Parameters<typeof name>[0]) =>
      say(`settings.providers.state.${key}`, { name: name(tool) });
    const expected = [
      ["claude", "ready", state("ready", "claude")],
      ["antigravity", "ready", state("ready", "antigravity")],
      ["pi", "ready", state("ready", "pi")],
      ["kiro", "signedOut", state("signedOut", "kiro")],
      ["opencode", "notSetUp", say("settings.providers.openCode.needsKey")],
      // Nobody could read its sign-in, and the page says so.
      ["grok", "found", state("signInUnread", "grok")],
    ] as const;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await page.goto("applycalm://app/index.html#settings/codex");
      // The list alone asks each of them. No page of theirs is open yet.
      for (const [tool, word] of expected) await shown(row(page, say, tool, word));
      for (const [tool, word, words] of expected) {
        await select(page, say, tool);
        await shown(header(page, say, word));
        await shown(statusRow(page, words));
        await shown(row(page, say, tool, word));
        await attachmentShot(page, join(shots, `${language}-${tool}.png`));
      }
    } finally {
      await app.close();
    }
  });

const LOOK = { language: "en", appearance: "light" } as const;
const say = messagesOf("en");
const go = (page: Page, place: string) => page.goto(`applycalm://app/index.html#${place}`);

void test(
  "the last answer stays while a tool is asked again, then the list follows",
  LIMIT,
  async () => {
    const made = computer("ready-again");
    hold(made, "antigravity", "models");
    const app = await open(made, LOOK);
    const { page } = app;
    const claude = () => timesAsked(made, "claude", "models");
    const signedOut = join(made.real, "claude-signed-out");
    /** What the row said stays while the answer is on its way, and the header says that it is. */
    const asks = async (begin: () => Promise<unknown>, last: Word, now: Word) => {
      hold(made, "claude", "models");
      const before = claude();
      await begin();
      await until("Claude Code asked", () => claude() > before);
      await shown(row(page, say, "claude", last));
      await shown(page.getByText(say("settings.providers.updatingLast")));
      release(made, "claude", "models");
      await shown(row(page, say, "claude", now));
      await shown(page.getByText(say("settings.providers.checkedNow")));
    };
    try {
      await go(page, "settings/codex");
      await shown(row(page, say, "claude", "ready"));
      // Nothing was known of it yet, and its answer is on its way.
      await shown(row(page, say, "antigravity", "checking"));
      release(made, "antigravity", "models");
      await shown(row(page, say, "antigravity", "ready"));
      await shown(page.getByText(say("settings.providers.checkedNow")));
      // The person signs out in Claude Code's own program, and opens Settings again a moment later.
      await go(page, "workspace/new");
      await shown(page.getByText(say("start.named")));
      writeFileSync(signedOut, "");
      await asks(() => go(page, "settings/codex"), "ready", "signedOut");
      // They sign in there again and come back to the window.
      rmSync(signedOut);
      await asks(() => comeBack(page), "signedOut", "ready");
      // Coming back while Check again runs doesn't bring an answer from before it back.
      writeFileSync(signedOut, "");
      const again = page.getByRole("button", { name: say("settings.providers.refresh") });
      const returns = async () => {
        const asked = claude();
        await again.click();
        await until("Claude Code asked anew", () => claude() > asked);
        await comeBack(page);
      };
      await asks(returns, "ready", "signedOut");
      rmSync(signedOut);
      await asks(() => comeBack(page), "signedOut", "ready");
      // An update elsewhere leaves them signed in, and a tool that is ready isn't started once more.
      const before = claude();
      upgrade(made, "claude", "2.9.9 (Claude Code)");
      await comeBack(page);
      await shown(rowOf(page, say, "claude").getByText("2.9.9"));
      await shown(page.getByText(say("settings.providers.checkedNow")));
      assert.equal(await row(page, say, "claude", "ready").count(), 1);
      assert.equal(claude(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "one ask answers the list and the tool's page, and none runs behind another section",
  LIMIT,
  async () => {
    const made = computer("ready-once");
    const app = await open(made, LOOK);
    const { page } = app;
    const pi = () => timesAsked(made, "pi", "models");
    try {
      await go(page, "settings/general");
      await until("Pi's version read", () => timesAsked(made, "pi", "version") > 0);
      await page.evaluate(() => window.applycalm.getProviders());
      assert.equal(pi(), 0);
      await go(page, "settings/codex");
      await shown(row(page, say, "pi", "ready"));
      assert.equal(pi(), 1);
      await select(page, say, "pi");
      await shown(detailOf(page).locator("[data-part=menu-models]"));
      await shown(header(page, say, "ready"));
      assert.equal(pi(), 1);
      // Check again on the page shows in the list too.
      await select(page, say, "kiro");
      await shown(header(page, say, "ready"));
      writeFileSync(join(made.real, "kiro-signed-out"), "");
      await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
      await shown(row(page, say, "kiro", "signedOut"));
      await shown(header(page, say, "signedOut"));
      // The person signs out elsewhere while another section of Settings shows.
      const before = pi();
      await go(page, "settings/general");
      await shown(page.locator("[data-section=general]"));
      writeFileSync(join(made.real, "claude-signed-out"), "");
      await go(page, "settings/kiro");
      await shown(row(page, say, "claude", "signedOut"));
      await until("Pi asked as Providers opens again", () => pi() > before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "OpenCode isn't ready after a check that failed, until it answers again",
  LIMIT,
  async () => {
    const made = computer("ready-failed");
    const app = await open(made, LOOK);
    const { page } = app;
    const openCode = () => timesAsked(made, "opencode", "models");
    try {
      await go(page, "settings/codex");
      await shown(row(page, say, "opencode", "ready"));
      fails(made, "opencode", "models");
      await comeBack(page);
      await shown(row(page, say, "opencode", "found"));
      works(made, "opencode", "models");
      hold(made, "opencode", "models");
      const before = openCode();
      await comeBack(page);
      await until("OpenCode asked", () => openCode() > before);
      await shown(row(page, say, "opencode", "checking"));
      release(made, "opencode", "models");
      await shown(row(page, say, "opencode", "ready"));
    } finally {
      await app.close();
    }
  },
);

void test("a second return while Check again runs waits for the newest answer", LIMIT, async () => {
  const made = computer("ready-twice");
  const app = await open(made, LOOK);
  const { page } = app;
  // Its list takes one call, so what was asked so far is one whole answer.
  const agy = () => timesAsked(made, "antigravity", "models");
  try {
    await go(page, "settings/codex");
    await shown(row(page, say, "antigravity", "ready"));
    await shown(page.getByText(say("settings.providers.checkedNow")));
    hold(made, "antigravity", "models");
    const before = agy();
    await page.getByRole("button", { name: say("settings.providers.refresh") }).click();
    await until("Antigravity asked anew", () => agy() > before);
    await comeBack(page);
    // Check again has its answer, and the one of the return is on its way.
    releaseSoFar(made, "antigravity", "models");
    await until("Antigravity asked on the return", () => agy() > before + 1);
    writeFileSync(join(made.real, "antigravity-signed-out"), "");
    await comeBack(page);
    release(made, "antigravity", "models");
    await shown(row(page, say, "antigravity", "signedOut"));
    await until("Antigravity asked on the last return", () => agy() > before + 2);
  } finally {
    await app.close();
  }
});
