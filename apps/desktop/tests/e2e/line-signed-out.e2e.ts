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
    await page.screenshot({ path: join(shots, `${name}-${appearance}.png`) });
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
  await setPageSize(page, { width: 1280, height: 800 });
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
  const reason = say("line.waitsForSignIn");
  assert.deepEqual(await lineOf(page).locator("[data-reason]").allInnerTexts(), [reason, reason]);
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, the line waits for a sign-in and then goes on by itself`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`line-signed-out-${language}`);
      const bin = join(providerRootOf(userData), "bin");
      mkdirSync(bin, { recursive: true });
      plantCli(bin, "claude");
      writeFileSync(join(bin, "claude-signed-out"), "");
      const settings = { language, appearance: "light", cliModel: "claude/opus" } as const;
      const app = await startApp(userData, settings, SCRIPTED);
      const { page } = app;
      const words = say("line.signedOut", { name: NAME });
      const account = detailOf(page).locator("[data-part=cli-account]");
      try {
        await threeWait(page, say, words);
        assert.equal(runsIn(userData), 1);
        await pictures(page, `${language}-line`);
        // The page of one that waits says it over its message box, with the same way to the account.
        const [second = ""] = await inLine(page);
        await lineOf(page).locator(`a[href$='workspace/${second}']`).click();
        await shown(notice(page).getByText(words, { exact: true }), { timeout: STEP_MS });
        await pictures(page, `${language}-strip`);
        const way = say("run.fix.open", { name: NAME });
        await notice(page).getByRole("link", { name: way, exact: true }).click();
        // The tool says that it finished, and nobody is signed in to it all the same.
        writeFileSync(join(bin, "half-in"), "");
        await signsIn(page, say, bin);
        await shown(account.getByText(say("settings.providers.tool.failed", { name: NAME })), {
          timeout: STEP_MS,
        });
        assert.deepEqual([(await inLine(page)).length, runsIn(userData)], [2, 1]);
        rmSync(join(bin, "half-in"));
        await signsIn(page, say, bin);
        await shown(
          account.getByText(say("settings.providers.tool.signedInDone", { name: NAME })),
          {
            timeout: STEP_MS,
          },
        );
        // The second one starts by itself. The third is on the same website, so it waits for that one.
        const line = await until("the second one at work", async () => {
          const now = await page.evaluate(() => window.applycalm.getLine());
          return now.running.length === 1 ? now : undefined;
        });
        assert.deepEqual(line.running, [second]);
        assert.deepEqual(
          line.entries.map(({ why, beside, rests: rest }) => [why, beside, rest]),
          [["site", second, undefined]],
        );
        assert.equal(runsIn(userData), 2);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
