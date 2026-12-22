import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Page } from "playwright-core";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { dropFile } from "./cv-drop.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const work = { id: "codex-33333333-3333-4333-8333-333333333333", name: "Work" };
const side = { id: "codex-44444444-4444-4444-8444-444444444444", name: "Side" };

async function switchTo(page: Page, say: Say, id: string) {
  await page.goto(`applycalm://app/index.html#settings/codex/${id}`);
  const row = page.locator("[data-part=account-use]");
  await row.getByRole("button", { name: say("settings.providers.useForApplications") }).click();
  await shown(row.getByText(say("settings.providers.runsThis")));
  await page.keyboard.press("Escape");
  await shown(page.getByRole("dialog", { name: say("frame.settings") }), { state: "hidden" });
  await shown(page.getByText("lina.pdf", { exact: true }));
}

const picture = (name: string) => join(import.meta.dirname, "../../dist/oc-consent", `${name}.png`);

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    void test(
      `changing Codex accounts expires the CV question in ${language}, ${appearance}`,
      LIMIT,
      async () => {
        const folder = freshFolder(`import-consent-${language}-${appearance}`);
        const codexAccounts = [work, side];
        for (const { id } of codexAccounts)
          mkdirSync(join(folder, "codex-accounts", id, "home"), { recursive: true, mode: 0o700 });
        const turns = [
          { calls: [], unconfirmedProvider: "https://llm.example.com/v1" },
          { calls: [], unconfirmedProvider: "https://llm.example.com/v1" },
          { calls: [] },
        ];
        writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
        const app = await startApp(folder, {
          language,
          appearance,
          codexAccounts,
          codexAccount: work.id,
        });
        const say = messagesOf(language);
        const { page } = app;
        try {
          await page.goto("applycalm://app/index.html#cv/import");
          await setPageSize(page, { width: 1280, height: 800 });
          await dropFile(page, "lina.pdf");
          const find = page.getByRole("button", { name: say("import.find") });
          const confirm = page.getByRole("button", { name: say("import.providerYes") });
          await find.click();
          await shown(confirm);
          await page.screenshot({ path: picture(`${language}-${appearance}-question`) });
          await switchTo(page, say, side.id);
          await shown(find);
          assert.equal(await confirm.count(), 0);
          for (const size of [
            { width: 1280, height: 800 },
            { width: 960, height: 640 },
          ]) {
            await setPageSize(page, size);
            await shown(find);
            await page.screenshot({ path: picture(`${language}-${appearance}-${size.width}`) });
          }
          await switchTo(page, say, work.id);
          await shown(find);
          assert.equal(await confirm.count(), 0);
          await find.click();
          await shown(confirm);
          await confirm.click();
          await shown(page.getByText(say("import.nothing")));
        } finally {
          await app.close();
        }
      },
    );
  }
}

for (const language of ["en", "ar"] as const) {
  for (const appearance of ["light", "dark"] as const) {
    void test(
      `a provider whose address ApplyCalm cannot tell says it asks each time in ${language}, ${appearance}`,
      LIMIT,
      async () => {
        const folder = freshFolder(`import-consent-each-${language}-${appearance}`);
        const turns = [{ calls: [], unconfirmedService: "Amazon Bedrock" }, { calls: [] }];
        writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
        const app = await startApp(folder, { language, appearance });
        const say = messagesOf(language);
        const { page } = app;
        try {
          await page.goto("applycalm://app/index.html#cv/import");
          await setPageSize(page, { width: 1280, height: 800 });
          await dropFile(page, "lina.pdf");
          await page.getByRole("button", { name: say("import.find") }).click();
          await shown(page.getByText(say("import.providerEachTime")));
          assert.equal(await page.getByText(say("import.providerOnce")).count(), 0);
          await shown(page.getByText(say("import.providerWaits")));
          // The words on OpenAI and on Find entries are not about the service asked about.
          assert.equal(await page.getByText(say("import.readyNote")).count(), 0);
          assert.equal(await page.getByText(say("training.note")).count(), 0);
          for (const width of [1280, 960]) {
            await setPageSize(page, { width, height: 800 });
            await shown(page.getByText("Amazon Bedrock"));
            await page.screenshot({ path: picture(`${language}-${appearance}-each-${width}`) });
          }
          await page.getByRole("button", { name: say("import.providerYes") }).click();
          await shown(page.getByText(say("import.nothing")));
        } finally {
          await app.close();
        }
      },
    );
  }
}
void test("the app stayed in the background", neverInFront);
