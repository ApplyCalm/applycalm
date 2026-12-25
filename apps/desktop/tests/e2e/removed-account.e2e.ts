// An application whose Codex account the person removed: Try again starts no other agent, the page
// says why and names the pick as removed, and any agent picked then goes on. Scripted turns.
//   bun apps/desktop/scripts/build.ts --test, then
//   bun apps/desktop/scripts/e2e.ts removed-account
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { siteCard } from "./job-steps.ts";
import { endWords, limitedCodex, limitShots, LOOKS, reachLimit } from "./limit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/removed-account");
rmSync(shots, { recursive: true, force: true });
// Made-up data only (AGENTS.md, rule 8).
const WORK = { id: "codex-33333333-3333-4333-8333-333333333333", name: "Work" };
const FORM = forms.pageUrl("greenhouse");

/** Removes the account Settings shows, as a person does. */
async function removeAccount(page: Page, say: Say) {
  const row = page.locator("[data-part=account-remove]");
  await shown(row, { timeout: STEP_MS });
  await row.getByRole("button").click();
  const sure = page.getByRole("alertdialog");
  await sure.getByRole("button", { name: say("remove.confirm"), exact: true }).click();
  await shown(row, { state: "hidden", timeout: STEP_MS });
}

for (const [language, appearance] of LOOKS) {
  const look = `${language}-${appearance}`;
  const say = messagesOf(language);

  void test(
    `a removed account's application starts on no other agent (${look})`,
    LIMIT,
    async () => {
      const looks = {
        language,
        appearance,
        resetsAt: undefined,
        form: FORM,
        shared: WORK,
      } as const;
      const app = await limitedCodex(`removed-${look}`, looks).start();
      const { page } = app;
      try {
        const link = forms.pageUrl("employer");
        const application = await reachLimit(page, say, link, endWords(say, language, undefined));
        await page.evaluate((pick) => window.applycalm.pickJobAgent(pick), {
          application,
          account: WORK.id,
        });
        const picker = page.locator("[data-part=agent-picker]");
        await shown(picker.filter({ hasText: WORK.name }));
        const address = page.url();
        await page.goto(`applycalm://app/index.html#settings/codex/${WORK.id}`);
        await removeAccount(page, say);
        await page.goto(address);
        const again = page.getByRole("button", { name: say("run.tryAgain"), exact: true });
        await again.click();
        const ended = page.getByText(say("run.ended.accountRemoved"), { exact: true });
        await shown(ended, { timeout: STEP_MS });
        await shown(picker.filter({ hasText: say("composer.removedAccount") }));
        await limitShots(page, shots, `${look}-ended`);
        const used = await page.evaluate(async (id) => {
          const { runs } = await window.applycalm.getJob(id);
          return runs.map(({ events }) => events.some((event) => event.kind === "agentUsed"));
        }, application);
        assert.deepEqual(used, [true, false]);
        await picker.click();
        const list = page.locator("[data-part=agent-popup]");
        const own = list.getByRole("option").filter({ hasText: say("composer.ownCodex") });
        await shown(own);
        // No model of Codex is listed yet, but this row already gives it the details.
        await shown(list.getByText(say("settings.providers.codexSharing"), { exact: true }));
        assert.equal(await list.getByText(WORK.name, { exact: true }).count(), 0);
        assert.equal(await list.locator("[role=option][aria-selected=true]").count(), 0);
        await limitShots(page, shots, `${look}-list`);
        await own.click();
        await shown(picker.filter({ hasText: say("composer.removedAccount") }), {
          state: "hidden",
        });
        await page.keyboard.press("Escape");
        await shown(list, { state: "hidden" });
        await again.click();
        await siteCard(page, say, FORM);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app stayed in the background", neverInFront);
