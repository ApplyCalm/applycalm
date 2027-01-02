// The line of applications that rests while nobody is signed in to the AI account of the next one, on
// a stand-in for Claude Code that calls no vendor: none of them starts a run that would only end
// there too, the app says whose sign-in it is with the way to it, and the line goes on by itself once
// the tool answers for an account, which its own word alone does not.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts line-signed-out
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { startFormServer } from "../forms/server.ts";
import { appearIn } from "./appear.ts";
import { freshFolder, LIMIT, providerRootOf, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { send } from "./job-steps.ts";
import { lineOf, notice } from "./line-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { detailOf } from "./provider-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/line-signed-out");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const PASTED = ["orchard", "birch", "cedar"]
  .map((name) => `${forms.pageUrl("employer")}?${name}`)
  .join("\n");
// The stand-in calls no AI, and each turn runs the tool itself in place of the fake.
const SCRIPTED = { APPLYCALM_FAKE_HARNESS: "" } as const;
const NAME = "Claude Code";

const inLine = (page: Page) =>
  page.evaluate(async () =>
    (await window.applycalm.getLine()).entries.map(({ application }) => application),
  );

/** How many runs the workspace on `userData` holds. */
function runsIn(userData: string): number {
  const database = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), {
    timeout: STEP_MS,
  });
  try {
    return database.prepare("SELECT id FROM agent_runs").all().length;
  } finally {
    database.close();
  }
}

/** Both looks of the page as it stands. */
async function pictures(page: Page, name: string): Promise<void> {
  for (const appearance of ["light", "dark"] as const) {
    await appearIn(page, appearance);
    await shown(page.locator("[data-part=sidebar]"));
    await attachmentShot(page, join(shots, `${name}-${appearance}.png`));
  }
}

/** Presses Sign in on the account's page, where the tool then says that the person finished. */
async function signsIn(page: Page, say: Say, bin: string): Promise<void> {
  const account = detailOf(page).locator("[data-part=cli-account]");
  await shown(account, { timeout: STEP_MS });
  writeFileSync(join(bin, "let-in"), "");
  const signIn = { name: say("settings.providers.signIn"), exact: true, disabled: false };
  await account.getByRole("button", signIn).click();
}

/** Pastes three links, whose first application finds nobody signed in, so the others wait. */
async function threeWait(page: Page, say: Say, words: string): Promise<void> {
  await send(page, say, PASTED);
  await shown(page.getByText(say("run.ended.cliSignedOut", { name: NAME })).first(), {
    timeout: STEP_MS,
  });
  const rests = lineOf(page).locator("[data-part=line-rests]");
  await shown(rests.getByText(words, { exact: true }), { timeout: STEP_MS });
  // The links join one after another, and the last one may still be on its way.
  await until("both others in the line", async () =>
    (await inLine(page)).length === 2 ? true : undefined,
  );
  const reason = say("line.waitsForSignIn", { name: NAME });
  const reasons = await lineOf(page).locator("[data-reason]").allInnerTexts();
  assert.deepEqual(
    reasons.map((text) => text.replaceAll("\u00A0", " ")),
    [reason, reason],
  );
}

/** The app with Claude Code's stand-in, which nobody is signed in to, and three jobs asked for. */
async function startsSignedOut(language: "en" | "ar") {
  const say = messagesOf(language);
  const userData = freshFolder(`line-signed-out-${language}`);
  const bin = join(providerRootOf(userData), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, "claude");
  writeFileSync(join(bin, "claude-signed-out"), "");
  const settings = { language, appearance: "light", cliModel: "claude/opus" } as const;
  const app = await startApp(userData, settings, SCRIPTED);
  return { ...app, say, bin, userData, words: say("line.signedOut", { name: NAME }) };
}

/** The sidebar says whose sign-in the line waits for, and so does the page of one that waits. */
async function readsBoth(page: Page, say: Say, words: string, language: "en" | "ar") {
  await threeWait(page, say, words);
  await pictures(page, `${language}-line`);
  const [second = ""] = await inLine(page);
  await lineOf(page).locator(`a[href$='workspace/${second}']`).click();
  await shown(notice(page).getByText(words, { exact: true }), { timeout: STEP_MS });
  // A start would only end there, and take the application out of the line for good.
  assert.equal(
    await notice(page)
      .getByRole("button", { name: say("line.start") })
      .count(),
    0,
  );
  await pictures(page, `${language}-strip`);
  return second;
}

void test("the line waits for a sign-in and then goes on by itself (en)", LIMIT, async () => {
  const { page, close, say, bin, userData, words } = await startsSignedOut("en");
  const account = detailOf(page).locator("[data-part=cli-account]");
  try {
    const second = await readsBoth(page, say, words, "en");
    assert.equal(runsIn(userData), 1);
    const way = { name: say("line.signIn", { name: NAME }) };
    await notice(page).getByRole("link", way).click();
    // The tool says that it finished, and nobody is signed in to it all the same.
    writeFileSync(join(bin, "half-in"), "");
    await signsIn(page, say, bin);
    await shown(account.getByText(say("settings.providers.tool.failed", { name: NAME })), {
      timeout: STEP_MS,
    });
    assert.deepEqual([(await inLine(page)).length, runsIn(userData)], [2, 1]);
    rmSync(join(bin, "half-in"));
    await signsIn(page, say, bin);
    const done = say("settings.providers.tool.signedInDone", { name: NAME });
    await shown(account.getByText(done), { timeout: STEP_MS });
    // The second one starts by itself. The third is on the same website, so it waits for that one.
    const line = await until("the second one at work", async () => {
      const now = await page.evaluate(() => window.applycalm.getLine());
      return now.running.length === 1 ? now : undefined;
    });
    assert.deepEqual(line.running, [second]);
    assert.deepEqual(
      line.entries.map(({ why, beside, rests }) => [why, beside, rests]),
      [["site", second, undefined]],
    );
    assert.equal(runsIn(userData), 2);
  } finally {
    await close();
  }
});

void test(
  "the line and the page of one that waits say whose sign-in it is (ar)",
  LIMIT,
  async () => {
    const { page, close, say, words } = await startsSignedOut("ar");
    try {
      await readsBoth(page, say, words, "ar");
    } finally {
      await close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
