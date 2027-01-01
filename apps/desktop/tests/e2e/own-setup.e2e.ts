// Own-setup override end-to-end (ARCHITECTURE §3.3): off by default, requires confirming a plain
// warning in live Settings, persists across reads, and badges threads started that way. A run's
// first turn stays locked, so the badge shows from the turn after the site (Question 72), and a run
// with no site to confirm stays locked to its end (Question 104).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, openSettings, shown, startApp, watchFront } from "./app.ts";
import { attachmentShot, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, JOB, runsShown, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

/** The switches with a warning open, for a look by eye. */
const PICTURES = fileURLToPath(new URL("../../dist/e2e/own-setup", import.meta.url));
mkdirSync(PICTURES, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const TURNS = [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, FIT_TURN];

const CLAUDE = { cliModel: "claude/opus" } as const;
const OPENCODE = { openCode: { source: "direct", model: "openai/sample" } } as const;
const ANTIGRAVITY = { cliModel: "antigravity/sample" } as const;
const KIRO = { cliModel: "kiro/sample" } as const;
const GROK = { cliModel: "grok/sample" } as const;
const PI = { piModel: "openai/sample" } as const;
const EACH = [
  { language: "en", tool: "Codex", saved: { ownSetup: true }, with: {} },
  { language: "ar", tool: "Codex", saved: { ownSetup: true }, with: {} },
  { language: "en", tool: "Claude Code", saved: { ownSetupTools: ["claude"] }, with: CLAUDE },
  { language: "ar", tool: "Claude Code", saved: { ownSetupTools: ["claude"] }, with: CLAUDE },
  { language: "en", tool: "OpenCode", saved: { ownSetupTools: ["opencode"] }, with: OPENCODE },
  { language: "ar", tool: "OpenCode", saved: { ownSetupTools: ["opencode"] }, with: OPENCODE },
  {
    language: "en",
    tool: "Antigravity",
    saved: { ownSetupTools: ["antigravity"] },
    with: ANTIGRAVITY,
  },
  {
    language: "ar",
    tool: "Antigravity",
    saved: { ownSetupTools: ["antigravity"] },
    with: ANTIGRAVITY,
  },
  { language: "en", tool: "Kiro", saved: { ownSetupTools: ["kiro"] }, with: KIRO },
  { language: "ar", tool: "Kiro", saved: { ownSetupTools: ["kiro"] }, with: KIRO },
  { language: "en", tool: "Grok Build", saved: { ownSetupTools: ["grok"] }, with: GROK },
  { language: "ar", tool: "Grok Build", saved: { ownSetupTools: ["grok"] }, with: GROK },
  { language: "en", tool: "Pi", saved: { ownSetupTools: ["pi"] }, with: PI },
  { language: "ar", tool: "Pi", saved: { ownSetupTools: ["pi"] }, with: PI },
] as const;
for (const { language, tool, saved, with: picked } of EACH) {
  void test(`in ${language}, enabling own setup of ${tool} requires confirmation and badges runs started that way after the first turn`, async () => {
    const say = messagesOf(language);
    const userData = freshFolder(`own-setup-${language}`);
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: TURNS })}\n`);
    const running = await startApp(userData, { language, appearance: "light", ...picked });
    try {
      const { page } = running;
      await importCvs(page);
      await openSettings(page, "advanced");
      const section = page.locator('[data-part="advanced-settings"]');
      const advanced = section.getByRole("group", { name: tool, exact: true });
      await shown(advanced);

      await advanced
        .getByRole("button", { name: say("settings.advanced.turnOn", { name: tool }) })
        .click();
      const warning = page.locator('[data-part="own-setup-warning"]');
      await shown(warning);
      const shot = `${language}-${"ownSetup" in saved ? "codex" : saved.ownSetupTools[0]}.png`;
      await attachmentShot(page, join(PICTURES, shot));
      const confirm = warning.getByRole("button", {
        name: say("settings.advanced.confirm", { name: tool }),
      });
      // The last tool's warning opens past the end of the window.
      const inSight = await confirm.evaluate((button) => {
        const { left, bottom, width } = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(left + width / 2, bottom - 1));
      });
      assert.equal(inSight, true, `${tool} can be turned on without scrolling`);
      await confirm.click();
      await shown(advanced.getByRole("button", { name: say("settings.advanced.turnOff") }));
      await attachmentShot(page, join(PICTURES, shot.replace(".png", "-on.png")));

      const loaded = await page.evaluate(() => window.applycalm.getSettings());
      const { ownSetup, ownSetupTools } = loaded.settings;
      assert.deepEqual(
        { ...(ownSetup && { ownSetup }), ...(ownSetupTools && { ownSetupTools }) },
        saved,
      );

      await page.evaluate(() => {
        location.hash = "#workspace";
      });
      await page.getByLabel(say("composer.label")).fill(LINK);
      await page.getByRole("button", { name: say("composer.send") }).click();
      const card = await siteCard(page, say, FORM);
      const badge = page.locator('[data-part="own-setup-badge"]');
      assert.equal(await badge.count(), 0);

      await card.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      await shown(badge);
      assert.equal(await badge.textContent(), say("workspace.ownSetup"));
    } finally {
      await running.close();
    }
  });
}

// The first turn finds the job only on a board, so no site is ever confirmed.
const BOARD_TURN = {
  calls: [
    { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
    { name: "ac_browser_snapshot", arguments: {} },
    { name: "ac_job_record", arguments: JOB },
    {
      name: "ac_route_propose",
      arguments: { kind: "board_only", evidence: "Only a board lists it." },
    },
  ],
};

void test("with own setup on, a run with no site to confirm stays locked through its fit turn (Question 104)", async () => {
  const userData = freshFolder("own-setup-board");
  const turns = [IMPORT_TURN, BOARD_TURN, FIT_TURN];
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light", ownSetup: true });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await importCvs(page);
    await send(page, say, LINK);
    await fitCard(page, say);
    const marked = (await runsShown(page)).map((run) =>
      run.events.some((event) => event.kind === "ownSetup"),
    );
    assert.deepEqual(marked, [false, false]);
    assert.equal(await page.locator('[data-part="own-setup-badge"]').count(), 0);
  } finally {
    await app.close();
  }
});

void test("two tools go back to locked mode in one press each, however quick", async () => {
  const userData = freshFolder("own-setup-quick");
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: TURNS })}\n`);
  const ownSetupTools = ["claude", "opencode"] as const;
  const app = await startApp(userData, { language: "en", appearance: "light", ownSetupTools });
  const say = messagesOf("en");
  try {
    const { page } = app;
    await openSettings(page, "advanced");
    const section = page.locator('[data-part="advanced-settings"]');
    const back = section.getByRole("button", { name: say("settings.advanced.turnOff") });
    await shown(back.nth(1));
    // Both before the page can show what the first one saved.
    await back.evaluateAll((buttons) => {
      for (const button of buttons) if (button instanceof HTMLElement) button.click();
    });
    for (const name of ["Claude Code", "OpenCode"])
      await shown(section.getByRole("button", { name: say("settings.advanced.turnOn", { name }) }));
    const { settings } = await page.evaluate(() => window.applycalm.getSettings());
    assert.equal(settings.ownSetupTools, undefined);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
